import {
  MAX_BACKUP_BYTES,
  createVault,
  exportReadable as vaultExportReadable,
  importBackup as vaultImportBackup,
  parseBackup,
  previewBackup as vaultPreviewBackup,
  unlockWithPassword,
  unlockWithRecoveryKey,
  type BackupPreview,
  type Entry,
  type Vault,
} from '@memoirly/vault';
import { IndexedDbVaultStore } from './local-store.js';
import type { VaultStore } from '@memoirly/vault/store';

/** A local store also supports wiping the whole vault. */
export interface LocalStore extends VaultStore {
  wipe(): Promise<void>;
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
  previewBackup(text: string, password: string): Promise<BackupPreview>;
  importBackup(text: string, password: string): Promise<BackupPreview>;
  exportReadable(): Promise<Entry[]>;
  wipe(): Promise<void>;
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

  async previewBackup(text: string, password: string): Promise<BackupPreview> {
    const size = new TextEncoder().encode(text).length;
    if (size > MAX_BACKUP_BYTES) throw new Error('Backup file is too large');
    return vaultPreviewBackup(parseBackup(text, size), this.require(), password);
  }

  async importBackup(text: string, password: string): Promise<BackupPreview> {
    const size = new TextEncoder().encode(text).length;
    if (size > MAX_BACKUP_BYTES) throw new Error('Backup file is too large');
    const backup = parseBackup(text, size);
    return vaultImportBackup(backup, this.require(), password);
  }

  exportReadable(): Promise<Entry[]> { return vaultExportReadable(this.require()); }
  wipe(): Promise<void> { this.lock(); return this.store.wipe(); }
}
