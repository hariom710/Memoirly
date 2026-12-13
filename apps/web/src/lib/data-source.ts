import {
  createVault,
  exportReadable as vaultExportReadable,
  importBackup as vaultImportBackup,
  parseBackup,
  previewBackup as vaultPreviewBackup,
  verifyBackup as vaultVerifyBackup,
  unlockWithPassword,
  unlockWithRecoveryKey,
  type BackupPreview,
  type Entry,
  type NewEntryInput,
  type PrivateProfile,
  type Vault,
} from '@memoirly/vault';
import { getBackupLimitBytes } from './backup-limit.js';
import { IndexedDbVaultStore } from './local-store.js';
import type { VaultStore } from '@memoirly/vault/store';
import type {
  AttachmentValue,
  AttachmentChunkValue,
  MoodValue,
  HabitValue,
  MealValue,
  SleepValue,
  GoalValue,
  GratitudeValue,
  DreamValue,
  ExpenseValue,
  TaskValue,
  MilestoneValue,
  TimelineValue,
} from '@memoirly/vault';

/** A local store also supports wiping the whole vault. */
export interface LocalStore extends VaultStore {
  wipe(): Promise<void>;
}

export interface RevisionInfo {
  id: string;
  savedAt: string;
  entry: Entry;
}

export interface TrashInfo {
  id: string;
  deletedAt: string;
  entry: Entry;
}

export interface DataSource {
  readonly mode: 'server' | 'local';
  create(password: string): Promise<{ recoveryKey: string }>;
  unlock(password: string): Promise<void>;
  unlockRecovery(key: string): Promise<void>;
  lock(): void;
  isUnlocked(): boolean;
  listDates(): Promise<string[]>;
  readProfile(): Promise<PrivateProfile | null>;
  saveProfile(value: PrivateProfile): Promise<void>;
  readEntry(date: string): Promise<Entry | null>;
  writeEntry(date: string, content: string, food: string): Promise<void>;
  deleteEntry(date: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  resetPasswordWithRecoveryKey(recoveryKey: string, next: string): Promise<void>;
  regenerateRecoveryKey(): Promise<string>;
  exportBackup(): Promise<string>;
  audit(): Promise<{ ok: boolean; checked: number; issues: Array<{ id: string; reason: string }> }>;
  verifyBackup(text: string, password: string): Promise<{ ok: true; records: number }>;
  previewBackup(text: string, password: string): Promise<BackupPreview>;
  importBackup(text: string, password: string): Promise<BackupPreview>;
  exportReadable(): Promise<Entry[]>;
  wipe(): Promise<void>;
  /** Additive v2 journal capabilities. Legacy entries stay readable via the methods above. */
  createEntry(date: string, input: NewEntryInput): Promise<Entry>;
  listEntries(date?: string): Promise<Entry[]>;
  searchEntries(query: string): Promise<Entry[]>;
  updateEntry(id: string, patch: Partial<NewEntryInput>): Promise<Entry>;
  saveDraft(date: string, input: NewEntryInput): Promise<Entry>;
  listDrafts(date?: string): Promise<Entry[]>;
  listRevisions(entryId: string): Promise<RevisionInfo[]>;
  restoreRevision(entryId: string, revisionId: string): Promise<Entry>;
  moveToTrash(id: string): Promise<string>;
  listTrash(): Promise<TrashInfo[]>;
  restoreFromTrash(trashId: string): Promise<Entry>;
  permanentlyDeleteTrash(trashId: string): Promise<void>;
  pruneTrash(retentionDays: number, now?: number): Promise<number>;
  wordCount(entry: Entry): number;
  saveTemplate(template: { id?: string; name: string; body: string }): Promise<{ id: string; name: string; body: string }>;
  listTemplates(): Promise<Array<{ id: string; name: string; body: string }>>;
  deleteTemplate(id: string): Promise<void>;

  /** Phase 3: life module accessors. */
  createMood(date: string, mood: string, intensity?: number, notes?: string): Promise<{ id: string; kind: 'mood'; value: MoodValue }>;
  listMoods(date?: string): Promise<Array<{ id: string; value: MoodValue }>>;
  createHabit(date: string, name: string, recurrence?: string, completed?: boolean): Promise<{ id: string; kind: 'habit'; value: HabitValue }>;
  listHabits(date?: string): Promise<Array<{ id: string; value: HabitValue }>>;
  createMeal(date: string, name: string, category?: string, timeOfDay?: string, notes?: string): Promise<{ id: string; kind: 'meal'; value: MealValue }>;
  listMeals(date?: string): Promise<Array<{ id: string; value: MealValue }>>;
  createSleep(date: string, bedtime: string, wakeTime: string, durationMinutes: number, quality?: string): Promise<{ id: string; kind: 'sleep'; value: SleepValue }>;
  listSleeps(date?: string): Promise<Array<{ id: string; value: SleepValue }>>;
  createGoal(date: string, target: string, deadline: string, progress?: number, milestones?: string[]): Promise<{ id: string; kind: 'goal'; value: GoalValue }>;
  listGoals(date?: string): Promise<Array<{ id: string; value: GoalValue }>>;
  createGratitude(date: string, text: string): Promise<{ id: string; kind: 'gratitude'; value: GratitudeValue }>;
  listGratitudes(date?: string): Promise<Array<{ id: string; value: GratitudeValue }>>;
  createDream(date: string, recall?: string, fragments?: string, lucid?: boolean): Promise<{ id: string; kind: 'dream'; value: DreamValue }>;
  listDreams(date?: string): Promise<Array<{ id: string; value: DreamValue }>>;
  createExpense(date: string, amount: number, currency: string, category?: string, vendor?: string): Promise<{ id: string; kind: 'expense'; value: ExpenseValue }>;
  listExpenses(date?: string): Promise<Array<{ id: string; value: ExpenseValue }>>;
  createTask(date: string, priority?: string, completed?: boolean, deadline?: string, recurrence?: string): Promise<{ id: string; kind: 'task'; value: TaskValue }>;
  listTasks(date?: string): Promise<Array<{ id: string; value: TaskValue }>>;
  createMilestone(date: string, title: string, achieved?: boolean, achievedAt?: string): Promise<{ id: string; kind: 'milestone'; value: MilestoneValue }>;
  listMilestones(date?: string): Promise<Array<{ id: string; value: MilestoneValue }>>;
  createTimeline(date: string, event: string, description?: string): Promise<{ id: string; kind: 'timeline'; value: TimelineValue }>;
  listTimelines(date?: string): Promise<Array<{ id: string; value: TimelineValue }>>;
  /** Generic authenticated tracker CRUD (local mode). */
  listTrackerValues<T>(kind: string): Promise<Array<{ id: string; value: T }>>;
  updateTrackerRecord<T>(id: string, kind: string, value: T): Promise<void>;
  deleteTrackerRecord(id: string): Promise<void>;
  /** Encrypted reversible tracker soft-delete (one shared mechanism). */
  moveTrackerToTrash(id: string, kind: string): Promise<string>;
  listTrackerTrash(): Promise<Array<{ id: string; deletedAt: string; trackerId: string; trackerKind: string; value: unknown }>>;
  restoreTrackerFromTrash(trashId: string): Promise<{ id: string; kind: string; value: unknown }>;
  permanentlyDeleteTrackerTrash(trashId: string): Promise<void>;
  /** Phase 4: Time Capsule. */
  createTimeCapsule(date: string, input: { title: string; content: string; openingDate: string; attachments?: string[]; favourite?: boolean; pinned?: boolean }): Promise<import('@memoirly/vault').Entry>;
  listTimeCapsules(date?: string): Promise<import('@memoirly/vault').Entry[]>;
  listOpenedTimeCapsules(): Promise<import('@memoirly/vault').Entry[]>;
  openTimeCapsule(capsuleId: string): Promise<void>;
  updateTimeCapsule(id: string, patch: Partial<Pick<import('@memoirly/vault').Entry, 'title' | 'content' | 'openingDate' | 'favourite' | 'pinned' | 'attachments'>>): Promise<import('@memoirly/vault').Entry>;
  /** Phase 4: Memory Collections. */
  createCollection(date: string, input: { title: string; description?: string; coverAttachmentId?: string; entryIds?: string[]; favourite?: boolean; pinned?: boolean }): Promise<import('@memoirly/vault').Entry>;
  updateCollection(id: string, patch: Partial<Pick<import('@memoirly/vault').Entry, 'title' | 'description' | 'coverAttachmentId' | 'entryIds'>>): Promise<import('@memoirly/vault').Entry>;
  listCollections(date?: string): Promise<import('@memoirly/vault').Entry[]>;
  listCollectionEntries(collectionId: string): Promise<import('@memoirly/vault').Entry[]>;
  addEntryToCollection(collectionId: string, entryId: string): Promise<void>;
  removeEntryFromCollection(collectionId: string, entryId: string): Promise<void>;
  deleteCollection(collectionId: string): Promise<void>;
  /** Phase 4: attachment accessors. */
  createAttachment(date: string, name: string, sizeBytes: number, mimeType: string, thumbnailBase64?: string): Promise<{ id: string; kind: 'attachment'; value: AttachmentValue }>;
  listAttachments(date?: string): Promise<Array<{ id: string; value: AttachmentValue }>>;
  createChunk(attachmentId: string, chunkIndex: number, totalChunks: number, plaintext: Uint8Array, chunkName: string): Promise<{ id: string; kind: 'attachment-chunk'; value: AttachmentChunkValue }>;
  listChunks(attachmentId: string): Promise<Array<{ id: string; value: AttachmentChunkValue }>>;
  reconstructAttachment(attachmentId: string): Promise<Uint8Array>;
  bindAttachmentManifest(attachmentId: string, chunkCount: number, contentHash?: string): Promise<AttachmentValue>;
  deleteAttachment(attachmentId: string): Promise<number>;
  renameAttachment(attachmentId: string, name: string): Promise<{ id: string; value: AttachmentValue }>;
  moveAttachmentToTrash(attachmentId: string): Promise<string>;
  listAttachmentTrash(): Promise<Array<{ id: string; deletedAt: string; attachmentId: string; attachment: AttachmentValue }>>;
  restoreAttachmentFromTrash(trashId: string): Promise<{ id: string; value: AttachmentValue }>;
  permanentlyDeleteAttachmentTrash(trashId: string): Promise<void>;
}

/** A transition was superseded by a lock or vault switch; its result is stale. */
export class VaultOperationCancelled extends Error {
  constructor() { super('Vault operation cancelled'); this.name = 'VaultOperationCancelled'; }
}

/** Local-only data source. No network, no account, no OPAQUE, no sync. */
export class LocalDataSource implements DataSource {
  readonly mode = 'local' as const;
  private vault: Vault | null = null;

  constructor(readonly store: LocalStore = new IndexedDbVaultStore()) {}

  private require(): Vault {
    if (!this.vault) throw new Error('Vault is locked');
    return this.vault;
  }

  /** Current vault transition lifecycle state machine. */
  private vaultTransitionState = 'IDLE';
  /** Monotonically increasing generation counter for stale-operation detection. */
  private vaultTransitionGeneration = 0;

  /** Guarded transition: ensures vault is IDLE before starting, resets state after completion or error. */
  private async guardedTransition<T>(
    name: string,
    op: () => Promise<T>
  ): Promise<T> {
    if (this.vaultTransitionState !== 'IDLE') {
      throw new Error(`Vault transition ${name} rejected: vault not IDLE (state=${this.vaultTransitionState})`);
    }
    this.vaultTransitionState = 'TRANSITIONING';
    this.vaultTransitionGeneration++;
    const generation = this.vaultTransitionGeneration;
    try {
      const result = await op();
      if (this.vaultTransitionGeneration !== generation) {
        // A lock or switch happened while this was in flight: discard the
        // unlocked keys so a late unlock cannot reopen the previous vault.
        this.vault?.lock();
        this.vault = null;
        throw new VaultOperationCancelled();
      }
      this.vaultTransitionState = 'IDLE';
      return result;
    } catch (e) {
      // On error, still reset to IDLE so retries are possible, but only for current generation
      if (this.vaultTransitionGeneration === generation) {
        this.vaultTransitionState = 'IDLE';
      }
      throw e;
    }
  }

  async create(password: string): Promise<{ recoveryKey: string }> {
    return this.guardedTransition('create', async () => {
      const made = await createVault(this.store, password);
      this.vault = made.vault;
      return { recoveryKey: made.recoveryKey };
    });
  }

  async unlock(password: string): Promise<void> {
    return this.guardedTransition('unlock', async () => {
      this.vault = await unlockWithPassword(this.store, password);
    });
  }

  async unlockRecovery(key: string): Promise<void> {
    return this.guardedTransition('unlockRecovery', async () => {
      this.vault = await unlockWithRecoveryKey(this.store, key);
    });
  }

  lock(): void {
    // Supersede in-flight work even when the guard rejects the lock itself.
    this.vaultTransitionGeneration += 1;
    // Prevent lock during a vault transition
    if (this.vaultTransitionState !== 'IDLE') {
      throw new Error('Vault lock rejected: transition in progress (state=' + this.vaultTransitionState + ')');
    }
    // Mark transition state as LOCKING to prevent new transitions from starting during lock
    this.vaultTransitionState = 'LOCKING';
    try {
      this.vault?.lock();
      this.vault = null;
    } finally {
      this.vaultTransitionState = 'IDLE';
    }
  }

  /** Lock without waiting for in-flight work: auto-lock must never hang. */
  forceLock(): void {
    this.vaultTransitionGeneration += 1;
    this.vaultTransitionState = 'IDLE';
    this.vault?.lock();
    this.vault = null;
  }

  /** Wait until no vault transition is in flight. UI callers await this before
   * locking or switching so user actions are never silently rejected. A timeout
   * returns false instead of delaying a lock indefinitely. */
  async waitForIdle(timeoutMs?: number): Promise<boolean> {
    const deadline = timeoutMs === undefined ? Infinity : Date.now() + timeoutMs;
    while (this.vaultTransitionState !== 'IDLE') {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return true;
  }

  isUnlocked(): boolean {
    return this.vault !== null;
  }

  listDates(): Promise<string[]> { return this.require().listDates(); }
  readProfile(): Promise<PrivateProfile | null> { return this.require().readProfile(); }
  saveProfile(value: PrivateProfile): Promise<void> { return this.require().saveProfile(value); }
  readEntry(date: string): Promise<Entry | null> { return this.require().readEntry(date); }
  async writeEntry(date: string, content: string, food: string): Promise<void> {
    await this.require().writeEntry(date, content, food);
  }
  deleteEntry(date: string): Promise<void> { return this.require().deleteEntry(date); }
  changePassword(current: string, next: string): Promise<void> { return this.require().changePassword(current, next); }
  resetPasswordWithRecoveryKey(recoveryKey: string, next: string): Promise<void> { return this.require().resetPasswordWithRecoveryKey(recoveryKey, next); }
  regenerateRecoveryKey(): Promise<string> { return this.require().regenerateRecoveryKey(); }
  exportBackup(): Promise<string> { return this.require().exportBackup(); }
  audit() { return this.require().audit(); }

  async verifyBackup(text: string, password: string): Promise<{ ok: true; records: number }> {
    const size = new TextEncoder().encode(text).length;
    return vaultVerifyBackup(parseBackup(text, size), password);
  }

  async previewBackup(text: string, password: string): Promise<BackupPreview> {
    const size = new TextEncoder().encode(text).length;
    if (size > getBackupLimitBytes()) throw new Error('Backup file is too large');
    return vaultPreviewBackup(parseBackup(text, size), this.require(), password);
  }

  async importBackup(text: string, password: string): Promise<BackupPreview> {
    const size = new TextEncoder().encode(text).length;
    if (size > getBackupLimitBytes()) throw new Error('Backup file is too large');
    const backup = parseBackup(text, size);
    return vaultImportBackup(backup, this.require(), password);
  }

  exportReadable(): Promise<Entry[]> { return vaultExportReadable(this.require()); }
  wipe(): Promise<void> { this.lock(); return this.store.wipe(); }

  createEntry(date: string, input: NewEntryInput): Promise<Entry> { return this.require().createEntry(date, input); }
  listEntries(date?: string): Promise<Entry[]> { return this.require().listEntries(date); }
  searchEntries(query: string): Promise<Entry[]> { return this.require().searchEntries(query); }
  updateEntry(id: string, patch: Partial<NewEntryInput>): Promise<Entry> { return this.require().updateEntry(id, patch); }
  saveDraft(date: string, input: NewEntryInput): Promise<Entry> { return this.require().saveDraft(date, input); }
  listDrafts(date?: string): Promise<Entry[]> { return this.require().listDrafts(date); }
  listRevisions(entryId: string): Promise<RevisionInfo[]> { return this.require().listRevisions(entryId); }
  restoreRevision(entryId: string, revisionId: string): Promise<Entry> { return this.require().restoreRevision(entryId, revisionId); }
  moveToTrash(id: string): Promise<string> { return this.require().moveToTrash(id); }
  listTrash(): Promise<TrashInfo[]> { return this.require().listTrash(); }
  restoreFromTrash(trashId: string): Promise<Entry> { return this.require().restoreFromTrash(trashId); }
  permanentlyDeleteTrash(trashId: string): Promise<void> { return this.require().permanentlyDeleteTrash(trashId); }
  pruneTrash(retentionDays: number, now?: number): Promise<number> { return this.require().pruneTrash(retentionDays, now); }
  wordCount(entry: Entry): number { return this.require().wordCount(entry); }
  saveTemplate(template: { id?: string; name: string; body: string }): Promise<{ id: string; name: string; body: string }> { return this.require().saveTemplate(template); }
  listTemplates(): Promise<Array<{ id: string; name: string; body: string }>> { return this.require().listTemplates(); }
  deleteTemplate(id: string): Promise<void> { return this.require().deleteTemplate(id); }

  /** Phase 3: life module accessors. */
  createMood(date: string, mood: string, intensity?: number, notes?: string): Promise<{ id: string; kind: 'mood'; value: MoodValue }> { return this.require().createMood(date, mood, intensity, notes); }
  listMoods(date?: string): Promise<Array<{ id: string; value: MoodValue }>> { return this.require().listMoods(date); }
  createHabit(date: string, name: string, recurrence?: string, completed?: boolean): Promise<{ id: string; kind: 'habit'; value: HabitValue }> { return this.require().createHabit(date, name, recurrence, completed); }
  listHabits(date?: string): Promise<Array<{ id: string; value: HabitValue }>> { return this.require().listHabits(date); }
  createMeal(date: string, name: string, category?: string, timeOfDay?: string, notes?: string): Promise<{ id: string; kind: 'meal'; value: MealValue }> { return this.require().createMeal(date, name, category, timeOfDay, notes); }
  listMeals(date?: string): Promise<Array<{ id: string; value: MealValue }>> { return this.require().listMeals(date); }
  createSleep(date: string, bedtime: string, wakeTime: string, durationMinutes: number, quality?: string): Promise<{ id: string; kind: 'sleep'; value: SleepValue }> { return this.require().createSleep(date, bedtime, wakeTime, durationMinutes, quality); }
  listSleeps(date?: string): Promise<Array<{ id: string; value: SleepValue }>> { return this.require().listSleeps(date); }
  createGoal(date: string, target: string, deadline: string, progress?: number, milestones?: string[]): Promise<{ id: string; kind: 'goal'; value: GoalValue }> { return this.require().createGoal(date, target, deadline, progress, milestones); }
  listGoals(date?: string): Promise<Array<{ id: string; value: GoalValue }>> { return this.require().listGoals(date); }
  createGratitude(date: string, text: string): Promise<{ id: string; kind: 'gratitude'; value: GratitudeValue }> { return this.require().createGratitude(date, text); }
  listGratitudes(date?: string): Promise<Array<{ id: string; value: GratitudeValue }>> { return this.require().listGratitudes(date); }
  createDream(date: string, recall?: string, fragments?: string, lucid?: boolean): Promise<{ id: string; kind: 'dream'; value: DreamValue }> { return this.require().createDream(date, recall, fragments, lucid); }
  listDreams(date?: string): Promise<Array<{ id: string; value: DreamValue }>> { return this.require().listDreams(date); }
  createExpense(date: string, amount: number, currency: string, category?: string, vendor?: string): Promise<{ id: string; kind: 'expense'; value: ExpenseValue }> { return this.require().createExpense(date, amount, currency, category, vendor); }
  listExpenses(date?: string): Promise<Array<{ id: string; value: ExpenseValue }>> { return this.require().listExpenses(date); }
  createTask(date: string, priority?: string, completed?: boolean, deadline?: string, recurrence?: string): Promise<{ id: string; kind: 'task'; value: TaskValue }> { return this.require().createTask(date, priority, completed, deadline, recurrence); }
  listTasks(date?: string): Promise<Array<{ id: string; value: TaskValue }>> { return this.require().listTasks(date); }
  createMilestone(date: string, title: string, achieved?: boolean, achievedAt?: string): Promise<{ id: string; kind: 'milestone'; value: MilestoneValue }> { return this.require().createMilestone(date, title, achieved, achievedAt); }
  listMilestones(date?: string): Promise<Array<{ id: string; value: MilestoneValue }>> { return this.require().listMilestones(date); }
  createTimeline(date: string, event: string, description?: string): Promise<{ id: string; kind: 'timeline'; value: TimelineValue }> { return this.require().createTimeline(date, event, description); }
  listTimelines(date?: string): Promise<Array<{ id: string; value: TimelineValue }>> { return this.require().listTimelines(date); }
  listTrackerValues<T>(kind: string): Promise<Array<{ id: string; value: T }>> { return this.require().listTrackerValues<T>(kind); }
  updateTrackerRecord<T>(id: string, kind: string, value: T): Promise<void> { return this.require().updateTrackerRecord(id, kind, value); }
  deleteTrackerRecord(id: string): Promise<void> { return this.require().deleteTrackerRecord(id); }
  moveTrackerToTrash(id: string, kind: string): Promise<string> { return this.require().moveTrackerToTrash(id, kind); }
  listTrackerTrash(): Promise<Array<{ id: string; deletedAt: string; trackerId: string; trackerKind: string; value: unknown }>> { return this.require().listTrackerTrash(); }
  restoreTrackerFromTrash(trashId: string): Promise<{ id: string; kind: string; value: unknown }> { return this.require().restoreTrackerFromTrash(trashId); }
  permanentlyDeleteTrackerTrash(trashId: string): Promise<void> { return this.require().permanentlyDeleteTrackerTrash(trashId); }
  createTimeCapsule(date: string, input: { title: string; content: string; openingDate: string; attachments?: string[]; favourite?: boolean; pinned?: boolean }): Promise<import('@memoirly/vault').Entry> { return this.require().createTimeCapsule(date, input); }
  listTimeCapsules(date?: string): Promise<import('@memoirly/vault').Entry[]> { return this.require().listTimeCapsules(date); }
  listOpenedTimeCapsules(): Promise<import('@memoirly/vault').Entry[]> { return this.require().listOpenedTimeCapsules(); }
  openTimeCapsule(capsuleId: string): Promise<void> { return this.require().openTimeCapsule(capsuleId); }
  updateTimeCapsule(id: string, patch: Partial<Pick<import('@memoirly/vault').Entry, 'title' | 'content' | 'openingDate' | 'favourite' | 'pinned' | 'attachments'>>): Promise<import('@memoirly/vault').Entry> { return this.require().updateTimeCapsule(id, patch); }
  updateCollection(id: string, patch: Partial<Pick<import('@memoirly/vault').Entry, 'title' | 'description' | 'coverAttachmentId' | 'entryIds'>>): Promise<import('@memoirly/vault').Entry> { return this.require().updateCollection(id, patch); }
  createCollection(date: string, input: { title: string; description?: string; coverAttachmentId?: string; entryIds?: string[]; favourite?: boolean; pinned?: boolean }): Promise<import('@memoirly/vault').Entry> { return this.require().createCollection(date, input); }
  listCollections(date?: string): Promise<import('@memoirly/vault').Entry[]> { return this.require().listCollections(date); }
  listCollectionEntries(collectionId: string): Promise<import('@memoirly/vault').Entry[]> { return this.require().listCollectionEntries(collectionId); }
  addEntryToCollection(collectionId: string, entryId: string): Promise<void> { return this.require().addEntryToCollection(collectionId, entryId); }
  removeEntryFromCollection(collectionId: string, entryId: string): Promise<void> { return this.require().removeEntryFromCollection(collectionId, entryId); }
  deleteCollection(collectionId: string): Promise<void> { return this.require().deleteCollection(collectionId); }

  /** Phase 4: attachment accessors. */
  createAttachment(date: string, name: string, sizeBytes: number, mimeType: string, thumbnailBase64?: string): Promise<{ id: string; kind: 'attachment'; value: AttachmentValue }> { return this.require().createAttachment(date, name, sizeBytes, mimeType, thumbnailBase64); }
  listAttachments(date?: string): Promise<Array<{ id: string; value: AttachmentValue }>> { return this.require().listAttachments(date); }

  /** Phase 4A: attachment chunk accessors. */
  createChunk(attachmentId: string, chunkIndex: number, totalChunks: number, plaintext: Uint8Array, chunkName: string): Promise<{ id: string; kind: 'attachment-chunk'; value: AttachmentChunkValue }> { return this.require().createChunk(attachmentId, chunkIndex, totalChunks, plaintext, chunkName); }
  listChunks(attachmentId: string): Promise<Array<{ id: string; value: AttachmentChunkValue }>> { return this.require().listChunks(attachmentId); }
  reconstructAttachment(attachmentId: string): Promise<Uint8Array> { return this.require().reconstructAttachment(attachmentId); }
  bindAttachmentManifest(attachmentId: string, chunkCount: number, contentHash?: string): Promise<AttachmentValue> { return this.require().bindAttachmentManifest(attachmentId, chunkCount, contentHash); }
  deleteAttachment(attachmentId: string): Promise<number> { return this.require().deleteAttachment(attachmentId); }
  renameAttachment(attachmentId: string, name: string): Promise<{ id: string; value: AttachmentValue }> { return this.require().renameAttachment(attachmentId, name); }
  moveAttachmentToTrash(attachmentId: string): Promise<string> { return this.require().moveAttachmentToTrash(attachmentId); }
  listAttachmentTrash(): Promise<Array<{ id: string; deletedAt: string; attachmentId: string; attachment: AttachmentValue }>> { return this.require().listAttachmentTrash(); }
  restoreAttachmentFromTrash(trashId: string): Promise<{ id: string; value: AttachmentValue }> { return this.require().restoreAttachmentFromTrash(trashId); }
  permanentlyDeleteAttachmentTrash(trashId: string): Promise<void> { return this.require().permanentlyDeleteAttachmentTrash(trashId); }
}
