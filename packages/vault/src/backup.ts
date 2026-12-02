import { getCryptoProvider, type CryptoProvider } from '@memoirly/crypto';
import { concatBytes, fromBase64Url } from '@memoirly/crypto/encoding';
import {
  ALL_RECORD_KINDS,
  BACKUP_FORMAT_VERSION,
  ENTRY_KIND,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_RECORDS,
  MAX_RECORD_BYTES,
  type Entry,
  type VaultHeader,
} from './constants.js';
import { recordAadV2, validateHeader } from './format.js';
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

export function parseBackup(text: string, sizeBytes: number, limit = MAX_BACKUP_BYTES): BackupFile {
  if (sizeBytes > limit) throw new Error(`Backup file is too large (limit ${Math.floor(limit / (1024 * 1024))} MB)`);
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
  const ids = Object.keys(backup.records);
  if (ids.length > MAX_BACKUP_RECORDS) throw new Error(`Backup has too many records (limit ${MAX_BACKUP_RECORDS})`);
  let decodedBytes = 0;
  for (const id of ids) {
    const blob = backup.records[id]!;
    if (!b64url.test(id) || typeof blob !== 'string' || !b64url.test(blob)) throw new Error('Invalid backup record');
    if (blob.length > MAX_RECORD_BYTES) throw new Error(`Backup record exceeds the ${Math.floor(MAX_RECORD_BYTES / (1024 * 1024))} MB record limit`);
    decodedBytes += Math.ceil((blob.length * 3) / 4);
    if (decodedBytes > limit) throw new Error(`Backup records exceed the ${Math.floor(limit / (1024 * 1024))} MB limit`);
  }
  if (typeof backup.integrity !== 'string' || !b64url.test(backup.integrity)) throw new Error('Invalid backup integrity');
  return { ...backup, header, records: backup.records, integrity: backup.integrity } as BackupFile;
}

interface SourceRecord {
  id: string;
  version: number;
  kind: string;
  value: Entry & { kind?: string };
}

async function sourceEntries(
  backup: BackupFile,
  secret: string,
  kind: 'password' | 'recovery',
  provider: CryptoProvider,
): Promise<SourceRecord[]> {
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

  const records: SourceRecord[] = [];
  for (const id of ids) {
    const bytes = fromBase64Url(backup.records[id]!);
    if (bytes.length < 29) throw new Error('Invalid backup record bytes');
    const version = bytes[0]!;
    const iv = bytes.slice(1, 13);
    const ciphertext = bytes.slice(13);
    const idBytes = fromBase64Url(id);
    if (version === 1) {
      try {
        const plain = await provider.decrypt(
          keys.content,
          iv,
          ciphertext,
          concatBytes(new Uint8Array([1]), keys.vaultId, idBytes),
        );
        records.push({ id, version, kind: ENTRY_KIND, value: JSON.parse(new TextDecoder().decode(plain)) as Entry });
        continue;
      } catch {
        throw new Error('Invalid backup record');
      }
    }
    if (version === 2) {
      let found = false;
      for (const recordKind of ALL_RECORD_KINDS) {
        try {
          const plain = await provider.decrypt(
            keys.content,
            iv,
            ciphertext,
            recordAadV2(keys.vaultId, idBytes, recordKind),
          );
          records.push({ id, version, kind: recordKind, value: JSON.parse(new TextDecoder().decode(plain)) as Entry });
          found = true;
          break;
        } catch { /* try the next known kind */ }
      }
      if (!found) throw new Error('Invalid backup record');
      continue;
    }
    throw new Error(`Unsupported backup record version: ${String(version)}`);
  }
  return records;
}

async function existingFor(target: Vault, record: SourceRecord): Promise<Entry | null> {
  if (record.version === 1) return target.readEntry(record.value.date ?? '');
  return (await target.listEntries(record.value.date ?? '')).find((entry) => entry.id === record.id) ?? null;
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
  for (const record of source) {
    if (!record.value.date) continue;
    const existing = await existingFor(target, record);
    if (!existing) result.added += 1;
    else if (Date.parse(existing.updatedAt) > Date.parse(record.value.updatedAt)) result.skippedNewer += 1;
    else result.changed += 1;
  }
  return result;
}

/** Verify a backup without importing anything: manifest, header and every record. */
export async function verifyBackup(
  backup: BackupFile,
  secret: string,
  provider: CryptoProvider = getCryptoProvider(),
  kind: 'password' | 'recovery' = 'password',
): Promise<{ ok: true; records: number }> {
  const records = await sourceEntries(backup, secret, kind, provider);
  return { ok: true, records: records.length };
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
  for (const record of source) {
    const existing = await existingFor(target, record);
    if (existing && Date.parse(existing.updatedAt) > Date.parse(record.value.updatedAt)) {
      result.skippedNewer += 1;
      continue;
    }
    const encrypted =
      record.version === 1
        ? await target.encryptEntryForStore(
            record.value.date ?? '',
            record.value.content ?? '',
            record.value.food ?? '',
            record.value.updatedAt,
          )
        : await target.encryptRecordForStore(record.id, record.kind, record.value);
    ops.push({ type: 'putRecord', id: encrypted.id, bytes: encrypted.bytes });
    if (record.value.date) {
      if (existing) result.changed += 1;
      else result.added += 1;
    }
  }
  await target.store.batch(ops);
  return result;
}

export async function exportReadable(vault: Vault): Promise<Entry[]> {
  return vault.listEntries();
}
