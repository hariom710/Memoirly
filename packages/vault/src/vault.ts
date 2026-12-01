import {
  DEFAULT_KDF,
  decodeRecoveryKey,
  encodeRecoveryKey,
  generateRecoveryKey,
  getCryptoProvider,
  type CryptoProvider,
} from '@memoirly/crypto';
import { concatBytes, fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import {
  ALL_RECORD_KINDS,
  KEY_BYTES,
  MAX_ENTRY_BODY_BYTES,
  type MoodValue,
  type HabitValue,
  type MealValue,
  type SleepValue,
  type GoalValue,
  type GratitudeValue,
  type DreamValue,
  type ExpenseValue,
  type TaskValue,
  type MilestoneValue,
  type TimelineValue,
  type AttachmentValue,
  type AttachmentChunkValue,
  MAX_CHUNK_BYTES,
  MAX_ATTACHMENT_BYTES,
  MAX_CHUNKS_PER_ATTACHMENT,
  ATTACHMENT_KIND,
  ATTACHMENT_CHUNK_KIND,
  MOOD_KIND,
  HABIT_KIND,
  MEAL_KIND,
  SLEEP_KIND,
  GOAL_KIND,
  GRATITUDE_KIND,
  DREAM_KIND,
  EXPENSE_KIND,
  TASK_KIND,
  MILESTONE_KIND,
  TIMELINE_KIND,
  SALT_BYTES,
  VAULT_ID_BYTES,
  DRAFT_KIND,
  ENTRY_KIND,
  REVISION_KIND,
  TRASH_KIND,
  TEMPLATE_KIND,
  type Entry,
  type NewEntryInput,
  type UnlockedKeys,
  type VaultHeader,
} from './constants.js';
import {
  decodeRecord,
  decodeWrappedBlob,
  encodeRecord,
  encodeRecordV2,
  recordAad,
  recordAadV2,
  validateHeader,
} from './format.js';
import type { VaultStore } from './store.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(date: string): boolean {
  if (!datePattern.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

async function wrap(provider: CryptoProvider, key: unknown, raw: Uint8Array): Promise<string> {
  const iv = provider.randomBytes(12);
  return toBase64Url(concatBytes(new Uint8Array([1]), iv, await provider.encrypt(key, iv, raw)));
}

async function unwrap(provider: CryptoProvider, key: unknown, blob: string): Promise<Uint8Array> {
  const { iv, ciphertext } = decodeWrappedBlob(blob);
  return provider.decrypt(key, iv, ciphertext);
}

async function deriveKeys(
  provider: CryptoProvider,
  dekRaw: Uint8Array,
  vaultId: Uint8Array,
): Promise<UnlockedKeys> {
  const deriveRaw = (label: string) =>
    provider.hkdfSha256(dekRaw, new Uint8Array(0), encoder.encode(`memoirly/vault/${label}/v1`), KEY_BYTES);
  const [contentRaw, foodRaw, metadataRaw, idSubkey] = await Promise.all([
    deriveRaw('content'),
    deriveRaw('food'),
    deriveRaw('metadata'),
    deriveRaw('ids'),
  ]);
  const [content, food, metadata] = await Promise.all([
    provider.importAesGcmKey(contentRaw, false),
    provider.importAesGcmKey(foodRaw, false),
    provider.importAesGcmKey(metadataRaw, false),
  ]);
  return { vaultId, content, food, metadata, idSubkey };
}

function strongPassword(password: string): void {
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('Password must be at least 12 characters');
  }
}

export class Vault {
  private keys: UnlockedKeys | null;
  private dekRaw: Uint8Array | null;
  private currentHeader: VaultHeader;

  constructor(
    readonly store: VaultStore,
    header: VaultHeader,
    keys: UnlockedKeys,
    dekRaw: Uint8Array,
    private readonly provider: CryptoProvider,
  ) {
    this.currentHeader = header;
    this.keys = keys;
    this.dekRaw = dekRaw.slice();
  }

  get header(): VaultHeader {
    return this.currentHeader;
  }

  private unlocked(): UnlockedKeys {
    if (!this.keys) throw new Error('Vault is locked');
    return this.keys;
  }

  lock(): void {
    this.keys = null;
    this.dekRaw = null;
  }

  async recordId(date: string): Promise<string> {
    if (!isValidDate(date)) throw new Error('Invalid date');
    const keys = this.unlocked();
    const raw = await this.provider.hkdfSha256(
      keys.idSubkey,
      keys.vaultId,
      encoder.encode(`memoirly/record/${date}/v1`),
      KEY_BYTES,
    );
    return toBase64Url(raw);
  }

  async readEntry(date: string): Promise<Entry | null> {
    const id = await this.recordId(date);
    const bytes = await this.store.getRecord(id);
    if (!bytes) return null;
    const keys = this.unlocked();
    const { iv, ciphertext } = decodeRecord(bytes);
    const plain = await this.provider.decrypt(keys.content, iv, ciphertext, recordAad(keys.vaultId, fromBase64Url(id)));
    return JSON.parse(decoder.decode(plain)) as Entry;
  }

  async writeEntry(date: string, content: string, food: string, updatedAt = new Date().toISOString()): Promise<void> {
    const keys = this.unlocked();
    const id = await this.recordId(date);
    const iv = this.provider.randomBytes(12);
    const plaintext = encoder.encode(JSON.stringify({ date, content, food, updatedAt } satisfies Entry));
    const ciphertext = await this.provider.encrypt(keys.content, iv, plaintext, recordAad(keys.vaultId, fromBase64Url(id)));
    await this.store.putRecord(id, encodeRecord(iv, ciphertext));
  }

  async deleteEntry(date: string): Promise<void> {
    await this.store.deleteRecord(await this.recordId(date));
  }

  async listDates(): Promise<string[]> {
    this.unlocked();
    const dates: string[] = [];
    for (const id of await this.store.listRecordIds()) {
      try {
        const read = await this.readAny<{ date?: string }>(id, [ENTRY_KIND]);
        if (read.value.date) dates.push(read.value.date);
      } catch { /* skip unrelated or unreadable records */ }
    }
    return [...new Set(dates)].sort();
  }

  // ---- v2 record foundation: multiple entries/day, metadata, revisions, drafts, trash ----

  private async v2Id(kind: string): Promise<string> {
    const keys = this.unlocked();
    const nonce = this.provider.randomBytes(16);
    const raw = await this.provider.hkdfSha256(
      keys.idSubkey,
      keys.vaultId,
      encoder.encode(`memoirly/v2/${kind}/${toBase64Url(nonce)}`),
      KEY_BYTES,
    );
    return toBase64Url(raw);
  }

  private async putV2(id: string, kind: string, value: unknown): Promise<void> {
    const keys = this.unlocked();
    const iv = this.provider.randomBytes(12);
    const plain = encoder.encode(JSON.stringify(value));
    if (plain.length > MAX_ENTRY_BODY_BYTES) throw new Error('Record exceeds the size limit');
    const ciphertext = await this.provider.encrypt(
      keys.content,
      iv,
      plain,
      recordAadV2(keys.vaultId, fromBase64Url(id), kind),
    );
    await this.store.putRecord(id, encodeRecordV2(iv, ciphertext));
  }

  private async readAny<T>(id: string, kinds: string[] = [ENTRY_KIND, DRAFT_KIND, REVISION_KIND, TRASH_KIND]) {
    const bytes = await this.store.getRecord(id);
    if (!bytes) throw new Error('Record not found');
    const { iv, ciphertext, version } = decodeRecord(bytes);
    const keys = this.unlocked();
    const idBytes = fromBase64Url(id);
    if (version === 1) {
      try {
        const plain = await this.provider.decrypt(keys.content, iv, ciphertext, recordAad(keys.vaultId, idBytes));
        return { value: JSON.parse(decoder.decode(plain)) as T, kind: ENTRY_KIND, version };
      } catch { /* try v2 AADs */ }
    }
    for (const kind of kinds) {
      try {
        const plain = await this.provider.decrypt(
          keys.content,
          iv,
          ciphertext,
          recordAadV2(keys.vaultId, idBytes, kind),
        );
        return { value: JSON.parse(decoder.decode(plain)) as T, kind, version };
      } catch { /* try next kind */ }
    }
    throw new Error('Could not decrypt record');
  }

  private async allOfKind<T>(kind: string): Promise<Array<{ id: string; value: T }>> {
    this.unlocked();
    const out: Array<{ id: string; value: T }> = [];
    for (const id of await this.store.listRecordIds()) {
      try {
        const read = await this.readAny<{ kind?: string }>(id, [kind]);
        if ((read.value.kind ?? ENTRY_KIND) === kind) out.push({ id, value: read.value as T });
      } catch { /* skip unrelated or unreadable records */ }
    }
    return out;
  }

  private async _base64encode(data: Uint8Array): Promise<string> {
    return btoa(String.fromCharCode(...new Uint8Array(data))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '+');
  }

  private async _base64decode(encoded: string): Promise<Uint8Array> {
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(b64.length + (4 - b64.length % 4) % 4, '=');
    const raw = atob(padded);
    return new Uint8Array(Array.from(raw).map((c) => c.charCodeAt(0)));
  }

  async createEntry(date: string, input: NewEntryInput, updatedAt = new Date().toISOString()): Promise<Entry> {
    if (!isValidDate(date)) throw new Error('Invalid date');
    const entry: Entry = {
      id: await this.v2Id(ENTRY_KIND),
      kind: ENTRY_KIND,
      date,
      title: input.title ?? '',
      content: input.content,
      contentFormat: input.contentFormat ?? 'markdown-v1',
      createdAt: updatedAt,
      food: input.food ?? '',
      tags: input.tags ?? [],
      category: input.category ?? '',
      mood: input.mood ?? '',
      favourite: input.favourite ?? false,
      pinned: input.pinned ?? false,
      updatedAt,
    };
    await this.putV2(entry.id!, ENTRY_KIND, entry);
    return entry;
  }

  async updateEntry(id: string, patch: Partial<NewEntryInput>): Promise<Entry> {
    const current = (await this.readAny<Entry>(id, [ENTRY_KIND])).value;
    if (current.kind !== ENTRY_KIND) throw new Error('Not an entry');
    const revisionId = await this.v2Id(REVISION_KIND);
    await this.putV2(revisionId, REVISION_KIND, {
      kind: REVISION_KIND,
      entryId: id,
      savedAt: new Date().toISOString(),
      entry: current,
    });
    const next: Entry = {
      ...current,
      ...patch,
      title: patch.title ?? current.title ?? '',
      food: patch.food ?? current.food ?? '',
      tags: patch.tags ?? current.tags ?? [],
      updatedAt: new Date().toISOString(),
    };
    await this.putV2(id, ENTRY_KIND, next);
    return next;
  }

  async listEntries(date?: string): Promise<Entry[]> {
    // allOfKind already includes legacy v1 records (their kind defaults to 'entry').
    const entries = (await this.allOfKind<Entry>(ENTRY_KIND)).map((item) => item.value);
    return entries
      .filter((entry) => !date || entry.date === date)
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }

  async searchEntries(query: string): Promise<Entry[]> {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return (await this.listEntries()).filter((entry) =>
      [entry.title, entry.content, entry.food, ...(entry.tags ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }

  wordCount(entry: Entry): number {
    return (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length;
  }

  async saveDraft(date: string, input: NewEntryInput): Promise<Entry> {
    if (!isValidDate(date)) throw new Error('Invalid date');
    const draft: Entry = {
      id: await this.v2Id(DRAFT_KIND),
      kind: DRAFT_KIND,
      date,
      content: input.content,
      contentFormat: input.contentFormat ?? 'markdown-v1',
      createdAt: new Date().toISOString(),
      title: input.title ?? '',
      food: input.food ?? '',
      updatedAt: new Date().toISOString(),
    };
    await this.putV2(draft.id!, DRAFT_KIND, draft);
    return draft;
  }

  async listDrafts(date?: string): Promise<Entry[]> {
    return (await this.allOfKind<Entry>(DRAFT_KIND))
      .map((item) => item.value)
      .filter((draft) => !date || draft.date === date);
  }

  async listRevisions(entryId: string): Promise<Array<{ id: string; savedAt: string; entry: Entry }>> {
    const revisions = await this.allOfKind<{ entryId: string; savedAt: string; entry: Entry }>(REVISION_KIND);
    return revisions
      .filter((item) => item.value.entryId === entryId)
      .map((item) => ({ id: item.id, savedAt: item.value.savedAt, entry: item.value.entry }));
  }

  async restoreRevision(entryId: string, revisionId: string): Promise<Entry> {
    const revision = (await this.readAny<{ entry: Entry }>(revisionId, [REVISION_KIND])).value;
    if (revision.entry?.id !== entryId) throw new Error('Revision does not belong to this entry');
    const restored: Entry = { ...revision.entry, updatedAt: new Date().toISOString() };
    await this.putV2(entryId, ENTRY_KIND, restored);
    return restored;
  }

  async moveToTrash(id: string): Promise<string> {
    const entry = (await this.readAny<Entry>(id, [ENTRY_KIND])).value;
    const trashId = await this.v2Id(TRASH_KIND);
    await this.putV2(trashId, TRASH_KIND, {
      kind: TRASH_KIND,
      entryId: id,
      deletedAt: new Date().toISOString(),
      entry,
    });
    await this.store.deleteRecord(id);
    return trashId;
  }

  async listTrash(): Promise<Array<{ id: string; deletedAt: string; entry: Entry }>> {
    const rows = await this.allOfKind<{ deletedAt: string; entry: Entry }>(TRASH_KIND);
    return rows.map((row) => ({ id: row.id, deletedAt: row.value.deletedAt, entry: row.value.entry }));
  }

  async restoreFromTrash(trashId: string): Promise<Entry> {
    const item = (await this.readAny<{ entry: Entry }>(trashId, [TRASH_KIND])).value;
    const entry = { ...item.entry, updatedAt: new Date().toISOString() };
    await this.putV2(entry.id!, ENTRY_KIND, entry);
    await this.store.deleteRecord(trashId);
    return entry;
  }

  async permanentlyDeleteTrash(trashId: string): Promise<void> {
    await this.store.deleteRecord(trashId);
  }

  /** Custom templates may contain personal text, so they are stored as encrypted records. */
  async saveTemplate(template: { id?: string; name: string; body: string }): Promise<{ id: string; name: string; body: string }> {
    const id = template.id ?? await this.v2Id(TEMPLATE_KIND);
    const saved = { id, kind: TEMPLATE_KIND, name: template.name, body: template.body, updatedAt: new Date().toISOString() };
    await this.putV2(id, TEMPLATE_KIND, saved);
    return { id, name: saved.name, body: saved.body };
  }

  async listTemplates(): Promise<Array<{ id: string; name: string; body: string }>> {
    const rows = await this.allOfKind<{ name: string; body: string }>(TEMPLATE_KIND);
    return rows.map((row) => ({ id: row.id, name: row.value.name, body: row.value.body }));
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.store.deleteRecord(id);
  }

  // ---- Phase 3: life module record kinds ----

  async createMood(date: string, mood: string, intensity?: number, notes?: string): Promise<{ id: string; kind: 'mood'; value: MoodValue }> {
    const entry: { id: string; kind: 'mood'; value: MoodValue } = {
      id: await this.v2Id(MOOD_KIND),
      kind: MOOD_KIND,
      value: { date, mood, intensity, notes, createdAt: new Date().toISOString() } as MoodValue,
    };
    await this.putV2(entry.id!, MOOD_KIND, entry.value);
    return entry;
  }

  async listMoods(date?: string): Promise<Array<{ id: string; value: MoodValue }>> {
    const all = await this.allOfKind<MoodValue>(MOOD_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createHabit(date: string, name: string, recurrence?: string, completed?: boolean): Promise<{ id: string; kind: 'habit'; value: HabitValue }> {
    const entry: { id: string; kind: 'habit'; value: HabitValue } = {
      id: await this.v2Id(HABIT_KIND),
      kind: HABIT_KIND,
      value: { date, name, recurrence, completed, createdAt: new Date().toISOString() } as HabitValue,
    };
    await this.putV2(entry.id!, HABIT_KIND, entry.value);
    return entry;
  }

  async listHabits(date?: string): Promise<Array<{ id: string; value: HabitValue }>> {
    const all = await this.allOfKind<HabitValue>(HABIT_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createMeal(date: string, name: string, category?: string, timeOfDay?: string, notes?: string): Promise<{ id: string; kind: 'meal'; value: MealValue }> {
    const entry: { id: string; kind: 'meal'; value: MealValue } = {
      id: await this.v2Id(MEAL_KIND),
      kind: MEAL_KIND,
      value: { date, name, category, timeOfDay, notes, createdAt: new Date().toISOString() } as MealValue,
    };
    await this.putV2(entry.id!, MEAL_KIND, entry.value);
    return entry;
  }

  async listMeals(date?: string): Promise<Array<{ id: string; value: MealValue }>> {
    const all = await this.allOfKind<MealValue>(MEAL_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createSleep(date: string, bedtime: string, wakeTime: string, durationMinutes: number, quality?: string): Promise<{ id: string; kind: 'sleep'; value: SleepValue }> {
    const entry: { id: string; kind: 'sleep'; value: SleepValue } = {
      id: await this.v2Id(SLEEP_KIND),
      kind: SLEEP_KIND,
      value: { date, bedtime, wakeTime, durationMinutes, quality, createdAt: new Date().toISOString() } as SleepValue,
    };
    await this.putV2(entry.id!, SLEEP_KIND, entry.value);
    return entry;
  }

  async listSleeps(date?: string): Promise<Array<{ id: string; value: SleepValue }>> {
    const all = await this.allOfKind<SleepValue>(SLEEP_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createGoal(date: string, target: string, deadline: string, progress?: number, milestones?: string[]): Promise<{ id: string; kind: 'goal'; value: GoalValue }> {
    const entry: { id: string; kind: 'goal'; value: GoalValue } = {
      id: await this.v2Id(GOAL_KIND),
      kind: GOAL_KIND,
      value: { date, target, deadline, progress, milestones, createdAt: new Date().toISOString() } as GoalValue,
    };
    await this.putV2(entry.id!, GOAL_KIND, entry.value);
    return entry;
  }

  async listGoals(date?: string): Promise<Array<{ id: string; value: GoalValue }>> {
    const all = await this.allOfKind<GoalValue>(GOAL_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createGratitude(date: string, text: string): Promise<{ id: string; kind: 'gratitude'; value: GratitudeValue }> {
    const entry: { id: string; kind: 'gratitude'; value: GratitudeValue } = {
      id: await this.v2Id(GRATITUDE_KIND),
      kind: GRATITUDE_KIND,
      value: { date, text, createdAt: new Date().toISOString() } as GratitudeValue,
    };
    await this.putV2(entry.id!, GRATITUDE_KIND, entry.value);
    return entry;
  }

  async listGratitudes(date?: string): Promise<Array<{ id: string; value: GratitudeValue }>> {
    const all = await this.allOfKind<GratitudeValue>(GRATITUDE_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createDream(date: string, recall?: string, fragments?: string, lucid?: boolean): Promise<{ id: string; kind: 'dream'; value: DreamValue }> {
    const entry: { id: string; kind: 'dream'; value: DreamValue } = {
      id: await this.v2Id(DREAM_KIND),
      kind: DREAM_KIND,
      value: { date, recall, fragments, lucid, createdAt: new Date().toISOString() } as DreamValue,
    };
    await this.putV2(entry.id!, DREAM_KIND, entry.value);
    return entry;
  }

  async listDreams(date?: string): Promise<Array<{ id: string; value: DreamValue }>> {
    const all = await this.allOfKind<DreamValue>(DREAM_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createExpense(date: string, amount: number, currency: string, category?: string, vendor?: string): Promise<{ id: string; kind: 'expense'; value: ExpenseValue }> {
    const entry: { id: string; kind: 'expense'; value: ExpenseValue } = {
      id: await this.v2Id(EXPENSE_KIND),
      kind: EXPENSE_KIND,
      value: { date, amount, currency, category, vendor, createdAt: new Date().toISOString() } as ExpenseValue,
    };
    await this.putV2(entry.id!, EXPENSE_KIND, entry.value);
    return entry;
  }

  async listExpenses(date?: string): Promise<Array<{ id: string; value: ExpenseValue }>> {
    const all = await this.allOfKind<ExpenseValue>(EXPENSE_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createTask(date: string, priority?: string, completed?: boolean, deadline?: string, recurrence?: string): Promise<{ id: string; kind: 'task'; value: TaskValue }> {
    const entry: { id: string; kind: 'task'; value: TaskValue } = {
      id: await this.v2Id(TASK_KIND),
      kind: TASK_KIND,
      value: { date, priority, completed, deadline, recurrence, createdAt: new Date().toISOString() } as TaskValue,
    };
    await this.putV2(entry.id!, TASK_KIND, entry.value);
    return entry;
  }

  async listTasks(date?: string): Promise<Array<{ id: string; value: TaskValue }>> {
    const all = await this.allOfKind<TaskValue>(TASK_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createMilestone(date: string, title: string, achieved?: boolean, achievedAt?: string): Promise<{ id: string; kind: 'milestone'; value: MilestoneValue }> {
    const entry: { id: string; kind: 'milestone'; value: MilestoneValue } = {
      id: await this.v2Id(MILESTONE_KIND),
      kind: MILESTONE_KIND,
      value: { date, title, achieved, achievedAt, createdAt: new Date().toISOString() } as MilestoneValue,
    };
    await this.putV2(entry.id!, MILESTONE_KIND, entry.value);
    return entry;
  }

  async listMilestones(date?: string): Promise<Array<{ id: string; value: MilestoneValue }>> {
    const all = await this.allOfKind<MilestoneValue>(MILESTONE_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createTimeline(date: string, event: string, description?: string): Promise<{ id: string; kind: 'timeline'; value: TimelineValue }> {
    const entry: { id: string; kind: 'timeline'; value: TimelineValue } = {
      id: await this.v2Id(TIMELINE_KIND),
      kind: TIMELINE_KIND,
      value: { date, event, description, createdAt: new Date().toISOString() } as TimelineValue,
    };
    await this.putV2(entry.id!, TIMELINE_KIND, entry.value);
    return entry;
  }

  async listTimelines(date?: string): Promise<Array<{ id: string; value: TimelineValue }>> {
    const all = await this.allOfKind<TimelineValue>(TIMELINE_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createAttachment(date: string, name: string, sizeBytes: number, mimeType: string, thumbnailBase64?: string): Promise<{ id: string; kind: 'attachment'; value: AttachmentValue }> {
    const id = await this.v2Id(ATTACHMENT_KIND);
    const value: AttachmentValue = {
      date,
      name,
      sizeBytes,
      mimeType,
      thumbnailBase64,
      createdAt: new Date().toISOString(),
    };
    await this.putV2(id, ATTACHMENT_KIND, value);
    return { id, kind: ATTACHMENT_KIND, value };
  }

  async listAttachments(date?: string): Promise<Array<{ id: string; value: AttachmentValue }>> {
    const all = await this.allOfKind<AttachmentValue>(ATTACHMENT_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  async createChunk(
    attachmentId: string,
    chunkIndex: number,
    totalChunks: number,
    plaintext: Uint8Array,
    chunkName: string,
  ): Promise<{ id: string; kind: 'attachment-chunk'; value: AttachmentChunkValue }> {
    if (chunkIndex < 0 || chunkIndex >= totalChunks) throw new Error('Invalid chunk index');
    if (totalChunks > MAX_CHUNKS_PER_ATTACHMENT) throw new Error('Too many chunks');
    if (plaintext.byteLength > MAX_CHUNK_BYTES) throw new Error('Chunk too large');
    if (plaintext.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('Attachment exceeds maximum size');

    const keys = await this.unlocked();
    const crypto = getCryptoProvider();
    const iv = crypto.randomBytes(12); // 96-bit IV for AES-GCM
    const aad = new TextEncoder().encode(`${ATTACHMENT_CHUNK_KIND}/${attachmentId}/${chunkIndex}`);

    const encrypted = await crypto.encrypt(keys.content, iv, plaintext, aad);

    // Compute content hash of the original plaintext using Web Crypto API
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hashBuffer = await (crypto as any).subtle.digest('SHA-256', plaintext);
    const contentHash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const id = await this.v2Id(ATTACHMENT_CHUNK_KIND);
    const value: AttachmentChunkValue = {
      chunkIndex,
      totalChunks,
      contentHash,
      encryptedChunk: await this._base64encode(encrypted),
      iv: await this._base64encode(iv),
      aad: await this._base64encode(aad),
      name: chunkName,
      sizeBytes: plaintext.byteLength,
    };
    await this.putV2(id, ATTACHMENT_CHUNK_KIND, value);
    return { id, kind: ATTACHMENT_CHUNK_KIND, value };
  }

  async listChunks(_attachmentId: string): Promise<Array<{ id: string; value: AttachmentChunkValue }>> {
    const all = await this.allOfKind<AttachmentChunkValue>(ATTACHMENT_CHUNK_KIND);
    return all.filter((item) => item.value.contentHash !== undefined).map((item) => ({ id: item.id, value: item.value }));
  }

  async reconstructAttachment(attachmentId: string): Promise<Uint8Array> {
    const chunks = await this.listChunks(attachmentId);
    if (chunks.length === 0) throw new Error('No chunks found for attachment');

    // Sort by chunk index
    chunks.sort((a, b) => a.value.chunkIndex - b.value.chunkIndex);

    // Verify content hash on first chunk (guaranteed non-empty by earlier check)
    // Use type assertion on array index; length check above guarantees chunks[0] exists.
    const firstChunk: AttachmentChunkValue = chunks[0]!.value as AttachmentChunkValue;
    const expectedHash = firstChunk.contentHash;

    // Decrypt each chunk and concatenate
    const keys = (await this.unlocked())!;
    const crypto = getCryptoProvider();
    let plaintext = new Uint8Array(0);

    for (const chunk of chunks) {
      const iv = new Uint8Array(await this._base64decode(chunk.value.iv));
      const encryptedChunk = new Uint8Array(await this._base64decode(chunk.value.encryptedChunk));
      const aad = new TextEncoder().encode(`${ATTACHMENT_CHUNK_KIND}/${attachmentId}/${chunk.value.chunkIndex}`);

      const decrypted = await crypto.decrypt(keys.content, iv, encryptedChunk, aad);
      plaintext = new Uint8Array([...plaintext, ...decrypted]);
    }

    // Verify content hash
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hashBuffer = await (crypto as any).subtle.digest('SHA-256', plaintext);
    const actualHash = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (actualHash !== expectedHash) throw new Error('Content hash mismatch - tampered or corrupted chunks');

    return plaintext;
  }

  /** Permanently removes trash records older than the configured retention window. */
  async pruneTrash(retentionDays: number): Promise<number> {
    if (!Number.isFinite(retentionDays) || retentionDays < 0) throw new Error('Invalid trash retention');
    const cutoff = Date.now() - retentionDays * 86_400_000;
    const rows = await this.allOfKind<{ deletedAt: string }>(TRASH_KIND);
    let removed = 0;
    for (const row of rows) {
      const deletedAt = Date.parse(row.value.deletedAt ?? '');
      if (Number.isFinite(deletedAt) && deletedAt < cutoff) {
        await this.store.deleteRecord(row.id);
        removed += 1;
      }
    }
    return removed;
  }

  /**
   * Decrypt and parse every stored record to detect corruption or tampering.
   * It cannot detect a whole-vault rollback or a record deletion (no global manifest yet).
   */
  async audit(): Promise<{ ok: boolean; checked: number; issues: Array<{ id: string; reason: string }> }> {
    const keys = this.unlocked();
    const issues: Array<{ id: string; reason: string }> = [];
    const ids = await this.store.listRecordIds();
    for (const id of ids) {
      const bytes = await this.store.getRecord(id);
      if (!bytes) {
        issues.push({ id, reason: 'record missing after listing' });
        continue;
      }
      try {
        const { iv, ciphertext, version } = decodeRecord(bytes);
        const idBytes = fromBase64Url(id);
        if (version === 1) {
          const plain = await this.provider.decrypt(keys.content, iv, ciphertext, recordAad(keys.vaultId, idBytes));
          JSON.parse(decoder.decode(plain));
        } else {
          let readable = false;
          for (const kind of ALL_RECORD_KINDS) {
            try {
              const plain = await this.provider.decrypt(
                keys.content,
                iv,
                ciphertext,
                recordAadV2(keys.vaultId, idBytes, kind),
              );
              JSON.parse(decoder.decode(plain));
              readable = true;
              break;
            } catch { /* try the next known kind */ }
          }
          if (!readable) throw new Error('no known kind decrypts this record');
        }
      } catch (error) {
        issues.push({ id, reason: error instanceof Error ? error.message : 'corrupt record' });
      }
    }
    return { ok: issues.length === 0, checked: ids.length, issues };
  }

  async changePassword(currentPassword: string, nextPassword: string): Promise<void> {
    strongPassword(nextPassword);
    const keys = this.unlocked();
    const dekRaw = this.dekRaw;
    if (!dekRaw) throw new Error('Vault is locked');
    const current = this.header.kdf;
    const currentKek = await this.provider.importAesGcmKey(
      await this.provider.argon2id(currentPassword, fromBase64Url(current.salt), current),
      false,
    );
    try {
      const { iv, ciphertext } = decodeWrappedBlob(this.currentHeader.wrappedDek);
      await this.provider.decrypt(currentKek, iv, ciphertext);
    } catch {
      throw new Error('Current password is incorrect');
    }
    const salt = toBase64Url(this.provider.randomBytes(SALT_BYTES));
    const nextKek = await this.provider.importAesGcmKey(
      await this.provider.argon2id(nextPassword, fromBase64Url(salt), current),
      false,
    );
    const header: VaultHeader = {
      ...this.header,
      kdf: { ...current, salt },
      wrappedDek: await wrap(this.provider, nextKek, dekRaw),
    };
    await this.store.putHeader(validateHeader(header));
    this.currentHeader = header;
    void keys;
  }

  /** Raw bytes for the backup format; still ciphertext, no keys involved. */
  async encryptedRecord(id: string): Promise<Uint8Array | null> {
    return this.store.getRecord(id);
  }

  async encryptEntryForStore(
    date: string,
    content: string,
    food: string,
    updatedAt: string,
  ): Promise<{ id: string; bytes: Uint8Array }> {
    const keys = this.unlocked();
    const id = await this.recordId(date);
    const iv = this.provider.randomBytes(12);
    const plaintext = encoder.encode(JSON.stringify({ date, content, food, updatedAt } satisfies Entry));
    const ciphertext = await this.provider.encrypt(keys.content, iv, plaintext, recordAad(keys.vaultId, fromBase64Url(id)));
    return { id, bytes: encodeRecord(iv, ciphertext) };
  }

  /** Re-encrypt a v2 record under this vault, preserving its opaque id, version and kind. */
  async encryptRecordForStore(
    id: string,
    kind: string,
    value: unknown,
  ): Promise<{ id: string; bytes: Uint8Array }> {
    const keys = this.unlocked();
    const iv = this.provider.randomBytes(12);
    const plaintext = encoder.encode(JSON.stringify(value));
    if (plaintext.length > MAX_ENTRY_BODY_BYTES) throw new Error('Record exceeds the size limit');
    const ciphertext = await this.provider.encrypt(
      keys.content,
      iv,
      plaintext,
      recordAadV2(keys.vaultId, fromBase64Url(id), kind),
    );
    return { id, bytes: encodeRecordV2(iv, ciphertext) };
  }

  /** Manifest is sealed under the metadata key; AES-GCM authenticates the header. */
  async exportBackup(): Promise<string> {
    const keys = this.unlocked();
    const ids = (await this.store.listRecordIds()).sort();
    const records: Record<string, string> = {};
    for (const id of ids) {
      const bytes = await this.store.getRecord(id);
      if (bytes) records[id] = toBase64Url(bytes);
    }
    const iv = this.provider.randomBytes(12);
    const manifest = encoder.encode(
      JSON.stringify({ vaultId: this.currentHeader.vaultId, ids }),
    );
    const aad = concatBytes(new Uint8Array([1]), keys.vaultId);
    const sealed = await this.provider.encrypt(keys.metadata, iv, manifest, aad);
    return JSON.stringify({
      app: 'memoirly-desktop',
      kind: 'encrypted',
      formatVersion: 1,
      header: this.currentHeader,
      records,
      integrity: toBase64Url(concatBytes(new Uint8Array([1]), iv, sealed)),
    });
  }

  async regenerateRecoveryKey(): Promise<string> {
    const dekRaw = this.dekRaw;
    if (!dekRaw || !this.keys) throw new Error('Vault is locked');
    const raw = generateRecoveryKey(this.provider);
    const recoveryKek = await this.provider.importAesGcmKey(raw, false);
    const header: VaultHeader = {
      ...this.header,
      wrappedDekRecovery: await wrap(this.provider, recoveryKek, dekRaw),
    };
    await this.store.putHeader(validateHeader(header));
    this.currentHeader = header;
    return encodeRecoveryKey(raw);
  }
}

export async function createVault(
  store: VaultStore,
  password: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<{ vault: Vault; recoveryKey: string }> {
  strongPassword(password);
  if (await store.getHeader()) throw new Error('A vault already exists in this store');
  const vaultId = provider.randomBytes(VAULT_ID_BYTES);
  const salt = provider.randomBytes(SALT_BYTES);
  const dekRaw = provider.randomBytes(KEY_BYTES);
  const recoveryRaw = generateRecoveryKey(provider);
  const [kek, recoveryKek] = await Promise.all([
    provider.importAesGcmKey(await provider.argon2id(password, salt, DEFAULT_KDF), false),
    provider.importAesGcmKey(recoveryRaw, false),
  ]);
  const header: VaultHeader = {
    formatVersion: 1,
    vaultId: toBase64Url(vaultId),
    kdf: { ...DEFAULT_KDF, salt: toBase64Url(salt) },
    wrappedDek: await wrap(provider, kek, dekRaw),
    wrappedDekRecovery: await wrap(provider, recoveryKek, dekRaw),
  };
  await store.putHeader(validateHeader(header));
  return {
    vault: new Vault(store, header, await deriveKeys(provider, dekRaw, vaultId), dekRaw, provider),
    recoveryKey: encodeRecoveryKey(recoveryRaw),
  };
}

export async function openHeader(
  header: VaultHeader,
  secret: string,
  kind: 'password' | 'recovery',
  provider: CryptoProvider,
): Promise<{ keys: UnlockedKeys; dekRaw: Uint8Array }> {
  validateHeader(header);
  const wrapped = kind === 'password' ? header.wrappedDek : header.wrappedDekRecovery;
  const key =
    kind === 'password'
      ? await provider.importAesGcmKey(
          await provider.argon2id(secret, fromBase64Url(header.kdf.salt), header.kdf),
          false,
        )
      : await provider.importAesGcmKey(decodeRecoveryKey(secret), false);
  const dekRaw = await unwrap(provider, key, wrapped);
  if (dekRaw.length !== KEY_BYTES) throw new Error('Invalid data key');
  return { keys: await deriveKeys(provider, dekRaw, fromBase64Url(header.vaultId)), dekRaw };
}

async function unlock(
  store: VaultStore,
  secret: string,
  provider: CryptoProvider,
  kind: 'password' | 'recovery',
): Promise<Vault> {
  const header = await store.getHeader();
  if (!header) throw new Error('No vault found');
  const { keys, dekRaw } = await openHeader(header, secret, kind, provider);
  return new Vault(store, header, keys, dekRaw, provider);
}

export const unlockWithPassword = (
  store: VaultStore,
  password: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<Vault> => unlock(store, password, provider, 'password');

export const unlockWithRecoveryKey = (
  store: VaultStore,
  recoveryKey: string,
  provider: CryptoProvider = getCryptoProvider(),
): Promise<Vault> => unlock(store, recoveryKey, provider, 'recovery');
