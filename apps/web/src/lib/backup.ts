import type { VaultEnvelope } from '@memoirly/crypto';
import { journalEntrySchema, journalTemplateSchema } from '@memoirly/shared';
import { z } from 'zod/v4';
import { api } from './api.js';

export const BACKUP_FORMAT_VERSION = 1;
export { MAX_BACKUP_BYTES, getBackupLimitBytes } from './backup-limit.js';
import { MAX_BACKUP_BYTES } from './backup-limit.js';

const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/);

const envelopeSchema = z.object({
  kdf: z.object({
    m: z.number().int().positive(),
    t: z.number().int().positive(),
    p: z.number().int().positive(),
    hashLength: z.literal(32),
    salt: b64url,
  }),
  wrappedDek: b64url,
  wrappedDekRecovery: b64url,
});

const entrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contentCt: b64url,
  foodCt: z.union([b64url, z.null()]),
  formatVersion: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
});

export const encryptedBackupSchema = z.object({
  app: z.literal('memoirly'),
  kind: z.literal('encrypted'),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  exportedAt: z.string().datetime(),
  username: z.string().min(1),
  envelope: envelopeSchema,
  entries: z.array(entrySchema),
  journalEntries: z.array(journalEntrySchema).optional(),
  journalTemplates: z.array(journalTemplateSchema).optional(),
});

export type BackupEntry = z.infer<typeof entrySchema>;
export type BackupJournalEntry = NonNullable<EncryptedBackup['journalEntries']>[number];
export type BackupJournalTemplate = NonNullable<EncryptedBackup['journalTemplates']>[number];
export type EncryptedBackup = z.infer<typeof encryptedBackupSchema> & { envelope: VaultEnvelope };
export interface DestinationEntry {
  date: string;
  version: number;
  updatedAt: string;
}
export interface PreviewCounts {
  added: number;
  changed: number;
  skippedNewer: number;
}

export function parseBackup(text: string, sizeBytes: number, limit = MAX_BACKUP_BYTES): EncryptedBackup {
  if (sizeBytes > limit) {
    throw new Error(`Backup file is too large (limit ${MAX_BACKUP_BYTES / (1024 * 1024)} MB).`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('This is not a valid JSON file.');
  }
  const parsed = encryptedBackupSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error('Not a Memoirly encrypted backup (format v1). Readable exports cannot be imported.');
  }
  return parsed.data as EncryptedBackup;
}

export function previewImport(entries: BackupEntry[], destination: DestinationEntry[]): PreviewCounts {
  const byDate = new Map(destination.map((entry) => [entry.date, entry]));
  const counts: PreviewCounts = { added: 0, changed: 0, skippedNewer: 0 };
  for (const entry of entries) {
    const existing = byDate.get(entry.date);
    if (!existing) counts.added += 1;
    else if (Date.parse(existing.updatedAt) > Date.parse(entry.updatedAt)) counts.skippedNewer += 1;
    else counts.changed += 1;
  }
  return counts;
}

export async function fetchEncryptedBackup(): Promise<EncryptedBackup> {
  const backup = await api<{
    username: string;
    envelope: VaultEnvelope;
    entries: BackupEntry[];
    journalEntries?: Array<z.infer<typeof journalEntrySchema>>;
    journalTemplates?: Array<z.infer<typeof journalTemplateSchema>>;
  }>('/account/export');
  return {
    app: 'memoirly',
    kind: 'encrypted',
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    username: backup.username,
    envelope: backup.envelope,
    entries: backup.entries,
    journalEntries: backup.journalEntries ?? [],
    journalTemplates: backup.journalTemplates ?? [],
  };
}

export function downloadJson(filename: string, value: unknown): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
