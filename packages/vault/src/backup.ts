import { getCryptoProvider, type CryptoProvider } from '@memoirly/crypto';
import { concatBytes, fromBase64Url } from '@memoirly/crypto/encoding';
import {
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_BYTES,
  type Entry,
  type VaultHeader,
} from './constants.js';
import { validateHeader } from './format.js';
import { openHeader, Vault } from './vault.js';

export interface BackupFile {
  app: 'memoirly-desktop';
  kind: 'encrypted';
  formatVersion: 1;
  header: VaultHeader;
  records: Record<string, string>;
  integrity: string;
}

export interface BackupPreview {
  added: number;
  changed: number;
  skippedNewer: number;
}

export const READABLE_EXPORT_WARNING =
  'This file contains your diary in plain text. Anyone who opens it can read every entry.';

const b64url = /^[A-Za-z0-9_-]*$/;

export function parseBackup(text: string, sizeBytes: number): BackupFile {
  if (sizeBytes > MAX_BACKUP_BYTES) throw new Error(`Backup file is too large (limit ${MAX_BACKUP_BYTES / (1024 * 1024)} MB)`);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Backup file is not valid JSON');
  }
  if (typeof value !== 'object' || value === null) throw new Error('Invalid backup file');
  const backup = value as Partial<BackupFile>;
  if (backup.app !== 'memoirly-desktop' || backup.kind !== 'encrypted' || backup.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error('Not a Memoirly desktop encrypted backup (format v1)');
  }
  const header = validateHeader(backup.header);
  if (typeof backup.records !== 'object' || backup.records === null) throw new Error('Invalid backup records');
  for (const [id, blob] of Object.entries(backup.records)) {
    if (!b64url.test(id) || typeof blob !== 'string' || !b64url.test(blob)) throw new Error('Invalid backup record');
  }
  if (typeof backup.integrity !== 'string' || !b64url.test(backup.integrity)) throw new Error('Invalid backup integrity');
  return { ...backup, header, records: backup.records, integrity: backup.integrity } as BackupFile;
}

async function sourceEntries(
  backup: BackupFile,
  secret: string,
  kind: 'password' | 'recovery',
  provider: CryptoProvider,
): Promise<Map<string, Entry>> {
  const { keys } = await openHeader(backup.header, secret, kind, provider);
  const integrity = fromBase64Url(backup.integrity);
  if (integrity[0] !== 1 || integrity.length < 29) throw new Error('Unsupported backup integrity');
  const manifestBytes = await provider.decrypt(
    keys.metadata,
    integrity.slice(1, 13),
    integrity.slice(13),
    concatBytes(new Uint8Array([1]), keys.vaultId),
  );
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as { vaultId: string; ids: string[] };
  if (manifest.vaultId !== backup.header.vaultId) throw new Error('Backup integrity manifest mismatch');
  const ids = Object.keys(backup.records).sort();
  if (JSON.stringify(manifest.ids) !== JSON.stringify(ids)) throw new Error('Backup record list was changed');

  const entries = new Map<string, Entry>();
  for (const id of ids) {
    const bytes = fromBase64Url(backup.records[id]!);
    if (bytes[0] !== 1 || bytes.length < 29) throw new Error('Invalid backup record bytes');
    const plain = await provider.decrypt(
      keys.content,
      bytes.slice(1, 13),
      bytes.slice(13),
      concatBytes(new Uint8Array([1]), keys.vaultId, fromBase64Url(id)),
    );
    entries.set(id, JSON.parse(new TextDecoder().decode(plain)) as Entry);
  }
  return entries;
}

export async function previewBackup(
  backup: BackupFile,
  target: Vault,
  secret: string,
  provider: CryptoProvider = getCryptoProvider(),
  kind: 'password' | 'recovery' = 'password',
): Promise<BackupPreview> {
  const source = await sourceEntries(backup, secret, kind, provider);
  const result: BackupPreview = { added: 0, changed: 0, skippedNewer: 0 };
  for (const entry of source.values()) {
    const existing = await target.readEntry(entry.date);
    if (!existing) result.added += 1;
    else if (Date.parse(existing.updatedAt) > Date.parse(entry.updatedAt)) result.skippedNewer += 1;
    else result.changed += 1;
  }
  return result;
}

export async function importBackup(
  backup: BackupFile,
  target: Vault,
  secret: string,
  provider: CryptoProvider = getCryptoProvider(),
  kind: 'password' | 'recovery' = 'password',
): Promise<BackupPreview> {
  const source = await sourceEntries(backup, secret, kind, provider);
  const result: BackupPreview = { added: 0, changed: 0, skippedNewer: 0 };
  const ops: Array<{ type: 'putRecord'; id: string; bytes: Uint8Array }> = [];
  for (const entry of source.values()) {
    const existing = await target.readEntry(entry.date);
    if (existing && Date.parse(existing.updatedAt) > Date.parse(entry.updatedAt)) {
      result.skippedNewer += 1;
      continue;
    }
    const encrypted = await target.encryptEntryForStore(entry.date, entry.content, entry.food, entry.updatedAt);
    ops.push({ type: 'putRecord', id: encrypted.id, bytes: encrypted.bytes });
    if (existing) result.changed += 1;
    else result.added += 1;
  }
  await target.store.batch(ops);
  return result;
}

export async function exportReadable(vault: Vault): Promise<Entry[]> {
  const dates = await vault.listDates();
  const entries: Entry[] = [];
  for (const date of dates) {
    const entry = await vault.readEntry(date);
    if (entry) entries.push(entry);
  }
  return entries;
}
