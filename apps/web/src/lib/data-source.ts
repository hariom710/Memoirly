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
  type Vault,
} from '@memoirly/vault';
import { getBackupLimitBytes } from './backup-limit.js';
import { IndexedDbVaultStore } from './local-store.js';
import type { VaultStore } from '@memoirly/vault/store';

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
  readEntry(date: string): Promise<Entry | null>;
  writeEntry(date: string, content: string, food: string): Promise<void>;
  deleteEntry(date: string): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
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
  pruneTrash(retentionDays: number): Promise<number>;
  wordCount(entry: Entry): number;
  saveTemplate(template: { id?: string; name: string; body: string }): Promise<{ id: string; name: string; body: string }>;
  listTemplates(): Promise<Array<{ id: string; name: string; body: string }>>;
  deleteTemplate(id: string): Promise<void>;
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

  async create(password: string): Promise<{ recoveryKey: string }> {
    const made = await createVault(this.store, password);
    this.vault = made.vault;
    return { recoveryKey: made.recoveryKey };
  }

  async unlock(password: string): Promise<void> {
    this.vault = await unlockWithPassword(this.store, password);
  }

  async unlockRecovery(key: string): Promise<void> {
    this.vault = await unlockWithRecoveryKey(this.store, key);
  }

  lock(): void {
    this.vault?.lock();
    this.vault = null;
  }

  isUnlocked(): boolean {
    return this.vault !== null;
  }

  listDates(): Promise<string[]> { return this.require().listDates(); }
  readEntry(date: string): Promise<Entry | null> { return this.require().readEntry(date); }
  async writeEntry(date: string, content: string, food: string): Promise<void> {
    await this.require().writeEntry(date, content, food);
  }
  deleteEntry(date: string): Promise<void> { return this.require().deleteEntry(date); }
  changePassword(current: string, next: string): Promise<void> { return this.require().changePassword(current, next); }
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
  pruneTrash(retentionDays: number): Promise<number> { return this.require().pruneTrash(retentionDays); }
  wordCount(entry: Entry): number { return this.require().wordCount(entry); }
  saveTemplate(template: { id?: string; name: string; body: string }): Promise<{ id: string; name: string; body: string }> { return this.require().saveTemplate(template); }
  listTemplates(): Promise<Array<{ id: string; name: string; body: string }>> { return this.require().listTemplates(); }
  deleteTemplate(id: string): Promise<void> { return this.require().deleteTemplate(id); }
}
