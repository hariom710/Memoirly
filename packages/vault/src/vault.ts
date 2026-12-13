import {
  DEFAULT_KDF,
  decodeRecoveryKey,
  encodeRecoveryKey,
  generateRecoveryKey,
  getCryptoProvider,
  toHex,
  type CryptoProvider,
} from '@memoirly/crypto';
import { concatBytes, fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import {
  ALL_RECORD_KINDS,
  KEY_BYTES,
  MAX_ENTRY_BODY_BYTES,
  PROFILE_KIND,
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
  TIMECAPSULE_KIND,
  COLLECTION_KIND,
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

/** Encrypted, vault-scoped private preferences. Never stored before unlock. */
export interface PrivateProfile {
  preferredName: string;
  avatar?: string;
  interests: string[];
  onboardingDone: boolean;
  onboardingStep?: number;
  theme?: string;
  modules?: string[];
}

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
    const limit = kind === ATTACHMENT_CHUNK_KIND ? MAX_CHUNK_BYTES * 2 : MAX_ENTRY_BODY_BYTES;
    if (plain.length > limit) throw new Error('Record exceeds the size limit');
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
        // readAny already proved which AAD decrypted this record; value.kind is
        // absent on attachment and life-module values, so trust the AAD result.
        if (read.kind === kind) out.push({ id, value: read.value as T });
      } catch { /* skip unrelated or unreadable records */ }
    }
    return out;
  }

  private _base64encode(data: Uint8Array): string {
    return toBase64Url(data);
  }

  private _base64decode(encoded: string): Uint8Array {
    return fromBase64Url(encoded);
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
      attachments: input.attachments ?? [],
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
    // Preserve the newer current record as a revision before restoring.
    const current = (await this.readAny<Entry>(entryId, [ENTRY_KIND])).value;
    const snapshotId = await this.v2Id(REVISION_KIND);
    await this.putV2(snapshotId, REVISION_KIND, {
      kind: REVISION_KIND,
      entryId,
      savedAt: new Date().toISOString(),
      entry: current,
    });
    const restored: Entry = { ...revision.entry, updatedAt: new Date().toISOString() };
    await this.putV2(entryId, ENTRY_KIND, restored);
    return restored;
  }

  async moveToTrash(id: string): Promise<string> {
    const entry = (await this.readAny<Entry>(id, [ENTRY_KIND, COLLECTION_KIND, TIMECAPSULE_KIND])).value;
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
    const rows = await this.allOfKind<{ deletedAt: string; entry?: Entry }>(TRASH_KIND);
    return rows
      .filter((row) => !!row.value.entry)
      .map((row) => ({ id: row.id, deletedAt: row.value.deletedAt, entry: row.value.entry! }));
  }

  async restoreFromTrash(trashId: string): Promise<Entry> {
    const item = (await this.readAny<{ entry: Entry }>(trashId, [TRASH_KIND])).value;
    const entry = { ...item.entry, updatedAt: new Date().toISOString() };
    await this.putV2(entry.id!, entry.kind ?? ENTRY_KIND, entry);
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

  /** Generic tracker listing; kind is authenticated via AAD. */
  async listTrackerValues<T>(kind: string): Promise<Array<{ id: string; value: T }>> {
    return this.allOfKind<T>(kind);
  }

  /** Generic tracker update; re-encrypts under the same authenticated kind/id. */
  async updateTrackerRecord<T>(id: string, kind: string, value: T): Promise<void> {
    this.unlocked();
    // Verify the record exists and is of this kind before overwriting.
    await this.readAny<unknown>(id, [kind]);
    await this.putV2(id, kind, value);
  }

  /** Generic tracker deletion. */
  async deleteTrackerRecord(id: string): Promise<void> {
    this.unlocked();
    await this.store.deleteRecord(id);
  }

  /** Encrypted, reversible soft-delete for any tracker kind. The original
   * id, value and timestamps are preserved inside an encrypted TRASH record. */
  async moveTrackerToTrash(id: string, kind: string): Promise<string> {
    this.unlocked();
    const value = (await this.readAny<unknown>(id, [kind])).value;
    const trashId = await this.v2Id(TRASH_KIND);
    await this.putV2(trashId, TRASH_KIND, {
      kind: TRASH_KIND,
      trackerId: id,
      trackerKind: kind,
      deletedAt: new Date().toISOString(),
      value,
    });
    await this.store.deleteRecord(id);
    return trashId;
  }

  /** All soft-deleted tracker records, one shared mechanism for all 11 kinds. */
  async listTrackerTrash(): Promise<Array<{ id: string; deletedAt: string; trackerId: string; trackerKind: string; value: unknown }>> {
    const rows = await this.allOfKind<{ trackerId?: string; trackerKind?: string; deletedAt: string; value?: unknown }>(TRASH_KIND);
    return rows
      .filter((row) => !!row.value.trackerId)
      .map((row) => ({
        id: row.id,
        deletedAt: row.value.deletedAt,
        trackerId: row.value.trackerId!,
        trackerKind: row.value.trackerKind!,
        value: row.value.value,
      }));
  }

  /** Restore a soft-deleted tracker without overwriting an existing record. */
  async restoreTrackerFromTrash(trashId: string): Promise<{ id: string; kind: string; value: unknown }> {
    const item = (await this.readAny<{ trackerId: string; trackerKind: string; value: unknown }>(trashId, [TRASH_KIND])).value;
    if (await this.store.getRecord(item.trackerId)) throw new Error('Record already exists; cannot restore over a newer record');
    await this.putV2(item.trackerId, item.trackerKind, item.value);
    await this.store.deleteRecord(trashId);
    return { id: item.trackerId, kind: item.trackerKind, value: item.value };
  }

  async permanentlyDeleteTrackerTrash(trashId: string): Promise<void> {
    await this.store.deleteRecord(trashId);
  }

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

  /** Time Capsule operations. Records stored as entry kind with metadata. */
  async createTimeCapsule(date: string, input: { title: string; content: string; openingDate: string; attachments?: string[]; favourite?: boolean; pinned?: boolean }): Promise<Entry> {
    const entry: Entry = {
      id: await this.v2Id(TIMECAPSULE_KIND),
      kind: TIMECAPSULE_KIND,
      date,
      content: input.content,
      title: input.title,
      openingDate: input.openingDate,
      attachments: input.attachments ?? [],
      favourite: input.favourite ?? false,
      pinned: input.pinned ?? false,
      updatedAt: new Date().toISOString(),
    };
    await this.putV2(entry.id!, TIMECAPSULE_KIND, entry);
    return entry;
  }

  async listTimeCapsules(date?: string): Promise<Entry[]> {
    return (await this.allOfKind<Entry>(TIMECAPSULE_KIND))
      .map((item) => item.value)
      .filter((capsule) => !date || capsule.openingDate === date);
  }

  async listOpenedTimeCapsules(): Promise<Entry[]> {
    const now = new Date().toISOString().split('T')[0] as string;
    return (await this.allOfKind<Entry>(TIMECAPSULE_KIND))
      .map((item) => item.value)
      .filter((capsule) => capsule.openingDate != null && capsule.openingDate <= now);
  }

  /** Deterministic id for the ordinary entry produced by opening a capsule.
   * Deriving it from the capsule id makes the write idempotent across restarts. */
  private async openedEntryId(capsuleId: string): Promise<string> {
    const keys = this.unlocked();
    const raw = await this.provider.hkdfSha256(
      keys.idSubkey,
      keys.vaultId,
      encoder.encode(`memoirly/capsule-open/${capsuleId}/v1`),
      KEY_BYTES,
    );
    return toBase64Url(raw);
  }

  private readonly openingLocks = new Map<string, Promise<void>>();

  async openTimeCapsule(capsuleId: string): Promise<void> {
    // Atomic + duplicate-safe: serialize concurrent openings for the same capsule
    const existing = this.openingLocks.get(capsuleId);
    if (existing) return existing;
    const task = this.doOpenCapsule(capsuleId).finally(() => { this.openingLocks.delete(capsuleId); });
    this.openingLocks.set(capsuleId, task);
    return task;
  }

  private async doOpenCapsule(capsuleId: string): Promise<void> {
    const capsule = (await this.readAny<Entry>(capsuleId, [TIMECAPSULE_KIND])).value;
    // Already opened -> no duplicate
    if (capsule.openedAt) return;
    const now = new Date().toISOString().split('T')[0] as string;
    // Application-level restriction (not a cryptographic time lock).
    if (capsule.openingDate && capsule.openingDate > now) {
      throw new Error('This capsule is not ready to open yet');
    }
    // Idempotent, crash-recoverable: the produced entry has a deterministic id.
    // If a previous attempt wrote it but was interrupted before the marker,
    // the next attempt detects it and only writes the marker -- no duplicate.
    const openedId = await this.openedEntryId(capsuleId);
    const entry: Entry = {
      id: openedId,
      kind: ENTRY_KIND,
      date: capsule.date,
      content: capsule.content,
      title: capsule.title,
      mood: capsule.mood,
      favourite: capsule.favourite,
      pinned: capsule.pinned,
      attachments: capsule.attachments,
      updatedAt: new Date().toISOString(),
    };
    const existing = await this.readAny<Entry | null>(openedId, [ENTRY_KIND]).catch(() => null);
    if (!existing?.value) await this.putV2(openedId, ENTRY_KIND, entry);
    await this.putV2(capsuleId, TIMECAPSULE_KIND, {
      ...capsule,
      openingDate: now,
      openedAt: capsule.openedAt ?? new Date().toISOString(),
      openedEntryId: openedId,
    } as Entry);
  }

  /** Edit a capsule's title / rich-text letter / future opening date. */
  async updateTimeCapsule(id: string, patch: Partial<Pick<Entry, 'title' | 'content' | 'openingDate' | 'favourite' | 'pinned' | 'attachments'>>): Promise<Entry> {
    const capsule = (await this.readAny<Entry>(id, [TIMECAPSULE_KIND])).value;
    if (capsule.openedAt) throw new Error('An opened capsule cannot be edited');
    if (patch.openingDate !== undefined && !isValidDate(patch.openingDate)) throw new Error('Invalid opening date');
    const next: Entry = { ...capsule, ...patch, updatedAt: new Date().toISOString() };
    await this.putV2(id, TIMECAPSULE_KIND, next);
    return next;
  }

  /** Collection operations. Records stored as entry kind with metadata fields. */
  async createCollection(date: string, input: { title: string; description?: string; coverAttachmentId?: string; entryIds?: string[]; favourite?: boolean; pinned?: boolean }): Promise<Entry> {
    const entry: Entry = {
      id: await this.v2Id(COLLECTION_KIND),
      kind: COLLECTION_KIND,
      date,
      title: input.title,
      description: input.description,
      coverAttachmentId: input.coverAttachmentId,
      entryIds: input.entryIds ?? [],
      favourite: input.favourite ?? false,
      pinned: input.pinned ?? false,
      updatedAt: new Date().toISOString(),
    };
    await this.putV2(entry.id!, COLLECTION_KIND, entry);
    return entry;
  }

  async updateCollection(id: string, patch: Partial<Pick<Entry, 'title' | 'description' | 'coverAttachmentId' | 'entryIds' | 'favourite' | 'pinned'>>): Promise<Entry> {
    const collection = (await this.readAny<Entry>(id, [COLLECTION_KIND])).value;
    const next: Entry = { ...collection, ...patch, updatedAt: new Date().toISOString() };
    await this.putV2(id, COLLECTION_KIND, next);
    return next;
  }

  async listCollections(date?: string): Promise<Entry[]> {
    return (await this.allOfKind<Entry>(COLLECTION_KIND))
      .map((item) => item.value)
      .filter((collection) => !date || collection.date === date);
  }

  async listCollectionEntries(collectionId: string): Promise<Entry[]> {
    const collection = (await this.readAny<Entry>(collectionId, [COLLECTION_KIND])).value;
    const entryIds = collection.entryIds ?? [];
    const allEntries = await this.allOfKind<Entry>(ENTRY_KIND);
    return allEntries
      .map((item) => item.value)
      .filter((entry) => entryIds.includes(entry.id ?? ''));
  }

  async addEntryToCollection(collectionId: string, entryId: string): Promise<void> {
    const collection = (await this.readAny<Entry>(collectionId, [COLLECTION_KIND])).value;
    const entryIds = [...new Set([...(collection.entryIds ?? []), entryId])];
    await this.putV2(collectionId, COLLECTION_KIND, {
      ...collection,
      entryIds,
    });
  }

  async removeEntryFromCollection(collectionId: string, entryId: string): Promise<void> {
    const collection = (await this.readAny<Entry>(collectionId, [COLLECTION_KIND])).value;
    const entryIds = collection.entryIds?.filter((id) => id !== entryId) ?? [];
    await this.putV2(collectionId, COLLECTION_KIND, {
      ...collection,
      entryIds,
    });
  }

  async deleteCollection(collectionId: string): Promise<void> {
    // Move collection to trash; original memories remain intact
    await this.moveToTrash(collectionId);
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

  // ---- attachments: bounded, authenticated binary storage ----

  private async sha256Hex(data: Uint8Array): Promise<string> {
    const digest = await this.provider.sha256(data);
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  private chunkAad(attachmentId: string, chunkIndex: number): Uint8Array {
    return encoder.encode(`${ATTACHMENT_CHUNK_KIND}/${attachmentId}/${chunkIndex}`);
  }

  async createAttachment(
    date: string,
    name: string,
    sizeBytes: number,
    mimeType: string,
    thumbnailBase64?: string,
    chunkCount?: number,
    contentHash?: string,
  ): Promise<{ id: string; kind: 'attachment'; value: AttachmentValue }> {
    if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new Error('Invalid attachment size');
    }
    if (chunkCount !== undefined && (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > MAX_CHUNKS_PER_ATTACHMENT)) {
      throw new Error('Invalid chunk count');
    }
    const id = await this.v2Id(ATTACHMENT_KIND);
    const value: AttachmentValue = {
      date, name, sizeBytes, mimeType, thumbnailBase64,
      createdAt: new Date().toISOString(), chunkCount, contentHash,
    };
    await this.putV2(id, ATTACHMENT_KIND, value);
    return { id, kind: ATTACHMENT_KIND, value };
  }

  /** Reads and authenticates the encrypted manifest for one attachment. */
  async getAttachment(attachmentId: string): Promise<{ id: string; value: AttachmentValue }> {
    const read = await this.readAny<AttachmentValue>(attachmentId, [ATTACHMENT_KIND]);
    if (read.kind !== ATTACHMENT_KIND) throw new Error('Not an attachment record');
    return { id: attachmentId, value: read.value };
  }

  async listAttachments(date?: string): Promise<Array<{ id: string; value: AttachmentValue }>> {
    const all = await this.allOfKind<AttachmentValue>(ATTACHMENT_KIND);
    return all
      .filter((item) => !date || item.value.date === date)
      .map((item) => ({ id: item.id, value: item.value }));
  }

  /** Binds the expected chunk count and whole-file hash into the encrypted manifest. */
  async bindAttachmentManifest(attachmentId: string, chunkCount: number, contentHash?: string): Promise<AttachmentValue> {
    const { value } = await this.getAttachment(attachmentId);
    if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > MAX_CHUNKS_PER_ATTACHMENT) {
      throw new Error('Invalid chunk count');
    }
    const bound: AttachmentValue = { ...value, chunkCount, contentHash };
    await this.putV2(attachmentId, ATTACHMENT_KIND, bound);
    return bound;
  }

  /** Renames only the encrypted manifest name; chunk bytes, AAD and hashes are untouched. */
  async renameAttachment(attachmentId: string, name: string): Promise<{ id: string; value: AttachmentValue }> {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid attachment name');
    const { value } = await this.getAttachment(attachmentId);
    const renamed: AttachmentValue = { ...value, name: name.trim() };
    await this.putV2(attachmentId, ATTACHMENT_KIND, renamed);
    return { id: attachmentId, value: renamed };
  }

  async createChunk(
    attachmentId: string,
    chunkIndex: number,
    totalChunks: number,
    plaintext: Uint8Array,
    chunkName: string,
  ): Promise<{ id: string; kind: 'attachment-chunk'; value: AttachmentChunkValue }> {
    const manifest = (await this.getAttachment(attachmentId)).value;
    if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > MAX_CHUNKS_PER_ATTACHMENT) {
      throw new Error('Invalid total chunks');
    }
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
      throw new Error('Invalid chunk index');
    }
    if (manifest.chunkCount !== undefined && totalChunks !== manifest.chunkCount) {
      throw new Error('Chunk count mismatch');
    }
    if (plaintext.byteLength > MAX_CHUNK_BYTES) throw new Error('Chunk too large');
    if (plaintext.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('Attachment exceeds maximum size');

    const existing = await this.listChunks(attachmentId);
    if (existing.some((item) => item.value.chunkIndex === chunkIndex)) throw new Error('Duplicate chunk');
    const written = existing.reduce((sum, item) => sum + item.value.sizeBytes, 0);
    if (written + plaintext.byteLength > manifest.sizeBytes) throw new Error('Attachment exceeds declared size');

    const id = await this.v2Id(ATTACHMENT_CHUNK_KIND);
    const value: AttachmentChunkValue = {
      attachmentId,
      chunkIndex,
      totalChunks,
      contentHash: await this.sha256Hex(plaintext),
      data: this._base64encode(plaintext),
      aad: this._base64encode(this.chunkAad(attachmentId, chunkIndex)),
      name: chunkName,
      sizeBytes: plaintext.byteLength,
    };
    await this.putV2(id, ATTACHMENT_CHUNK_KIND, value);
    return { id, kind: ATTACHMENT_CHUNK_KIND, value };
  }

  async listChunks(attachmentId: string): Promise<Array<{ id: string; value: AttachmentChunkValue }>> {
    const all = await this.allOfKind<AttachmentChunkValue>(ATTACHMENT_CHUNK_KIND);
    return all.filter((item) => item.value.attachmentId === attachmentId);
  }

  async reconstructAttachment(attachmentId: string): Promise<Uint8Array> {
    const manifest = (await this.getAttachment(attachmentId)).value;
    const chunks = await this.listChunks(attachmentId);
    if (chunks.length === 0) throw new Error('No chunks found for attachment');

    const expected = manifest.chunkCount ?? chunks[0]!.value.totalChunks;
    if (chunks.length !== expected) throw new Error('Missing or extra chunks');
    for (const chunk of chunks) {
      if (chunk.value.totalChunks !== expected) throw new Error('Chunk count mismatch');
    }
    chunks.sort((a, b) => a.value.chunkIndex - b.value.chunkIndex);
    for (let index = 0; index < chunks.length; index += 1) {
      if (chunks[index]!.value.chunkIndex !== index) throw new Error('Invalid chunk ordering');
    }
    const totalSize = chunks.reduce((sum, chunk) => sum + chunk.value.sizeBytes, 0);
    if (totalSize !== manifest.sizeBytes) throw new Error('Total size mismatch');

    const output = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      const identity = this._base64encode(this.chunkAad(attachmentId, chunk.value.chunkIndex));
      if (identity !== chunk.value.aad) throw new Error('AAD mismatch');
      const data = this._base64decode(chunk.value.data);
      if (data.byteLength !== chunk.value.sizeBytes) throw new Error('Chunk size mismatch');
      if (await this.sha256Hex(data) !== chunk.value.contentHash) throw new Error('Content hash mismatch');
      output.set(data, offset);
      offset += data.byteLength;
    }
    if (manifest.contentHash !== undefined && await this.sha256Hex(output) !== manifest.contentHash) {
      throw new Error('Manifest content hash mismatch');
    }
    return output;
  }

  /** Deletes the manifest and all its chunks (used by deletion and cancellation cleanup). */
  async deleteAttachment(attachmentId: string): Promise<number> {
    await this.getAttachment(attachmentId);
    const chunks = await this.listChunks(attachmentId);
    for (const chunk of chunks) await this.store.deleteRecord(chunk.id);
    await this.store.deleteRecord(attachmentId);
    return chunks.length;
  }

  /** Deletes chunks whose owning attachment no longer exists (interrupted writes). */
  async cleanupOrphanChunks(): Promise<number> {
    const chunks = await this.allOfKind<AttachmentChunkValue>(ATTACHMENT_CHUNK_KIND);
    const attachmentIds = new Set((await this.allOfKind<AttachmentValue>(ATTACHMENT_KIND)).map((item) => item.id));
    let removed = 0;
    for (const chunk of chunks) {
      if (!attachmentIds.has(chunk.value.attachmentId)) {
        await this.store.deleteRecord(chunk.id);
        removed += 1;
      }
    }
    return removed;
  }

  async moveAttachmentToTrash(attachmentId: string): Promise<string> {
    const attachment = (await this.getAttachment(attachmentId)).value;
    const trashId = await this.v2Id(TRASH_KIND);
    await this.putV2(trashId, TRASH_KIND, {
      kind: TRASH_KIND,
      attachmentId,
      deletedAt: new Date().toISOString(),
      attachment,
    });
    await this.store.deleteRecord(attachmentId);
    return trashId;
  }

  async listAttachmentTrash(): Promise<Array<{ id: string; deletedAt: string; attachmentId: string; attachment: AttachmentValue }>> {
    const rows = await this.allOfKind<{ deletedAt: string; attachmentId: string; attachment: AttachmentValue }>(TRASH_KIND);
    return rows
      .filter((row) => !!row.value.attachmentId)
      .map((row) => ({ id: row.id, deletedAt: row.value.deletedAt, attachmentId: row.value.attachmentId, attachment: row.value.attachment }));
  }

  async restoreAttachmentFromTrash(trashId: string): Promise<{ id: string; value: AttachmentValue }> {
    const item = (await this.readAny<{ attachmentId: string; attachment: AttachmentValue }>(trashId, [TRASH_KIND])).value;
    await this.putV2(item.attachmentId, ATTACHMENT_KIND, item.attachment);
    await this.store.deleteRecord(trashId);
    return { id: item.attachmentId, value: item.attachment };
  }

  async permanentlyDeleteAttachmentTrash(trashId: string): Promise<void> {
    const item = (await this.readAny<{ attachmentId: string }>(trashId, [TRASH_KIND])).value;
    for (const chunk of await this.listChunks(item.attachmentId)) await this.store.deleteRecord(chunk.id);
    await this.store.deleteRecord(trashId);
  }

  /** Permanently removes trash records older than the configured retention window. */
  async pruneTrash(retentionDays: number, now = Date.now()): Promise<number> {
    if (!Number.isFinite(retentionDays) || retentionDays < 0 || !Number.isFinite(now)) throw new Error('Invalid trash retention');
    const cutoff = now - retentionDays * 86_400_000;
    const rows = await this.allOfKind<{ deletedAt: string; attachmentId?: string }>(TRASH_KIND);
    let removed = 0;
    for (const row of rows) {
      const deletedAt = Date.parse(row.value.deletedAt ?? '');
      // Age >= retention is expired; inclusive cutoff also covers zero-day
      // retention when deletion and pruning share the same millisecond.
      if (Number.isFinite(deletedAt) && deletedAt <= cutoff) {
        if (row.value.attachmentId) {
          for (const chunk of await this.listChunks(row.value.attachmentId)) await this.store.deleteRecord(chunk.id);
        }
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

  /** Stable id: import re-encrypts under the target vault key without changing ids. */
  private profileId(): string {
    return toBase64Url(encoder.encode('memoirly/profile/v1'));
  }

  /** Pre-fix ids were derived from the vault id; keep them readable. */
  private async legacyProfileId(): Promise<string> {
    const keys = this.unlocked();
    const raw = await this.provider.hkdfSha256(
      keys.idSubkey, keys.vaultId, encoder.encode('memoirly/profile/v1'), KEY_BYTES,
    );
    return toBase64Url(raw);
  }

  async saveProfile(value: PrivateProfile): Promise<void> {
    await this.putV2(this.profileId(), PROFILE_KIND, value);
  }

  async readProfile(): Promise<PrivateProfile | null> {
    for (const id of [this.profileId(), await this.legacyProfileId()]) {
      try {
        const read = await this.readAny<PrivateProfile>(id, [PROFILE_KIND]);
        if (read.kind === PROFILE_KIND) return read.value;
      } catch { /* try the next known id */ }
    }
    return null;
  }

  /** Replace the password wrapper after recovery-key verification, keeping records and recovery key. */
  async resetPasswordWithRecoveryKey(recoveryKey: string, nextPassword: string): Promise<void> {
    strongPassword(nextPassword);
    const dekRaw = this.dekRaw;
    if (!dekRaw) throw new Error('Vault is locked');
    const recoveryRaw = decodeRecoveryKey(recoveryKey);
    const recoveryKek = await this.provider.importAesGcmKey(recoveryRaw, false);
    try {
      const { iv, ciphertext } = decodeWrappedBlob(this.currentHeader.wrappedDekRecovery);
      const opened = await this.provider.decrypt(recoveryKek, iv, ciphertext);
      if (toHex(opened) !== toHex(dekRaw)) throw new Error('Recovery key mismatch');
    } catch {
      throw new Error('Recovery key is incorrect');
    }
    const current = this.header.kdf;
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
