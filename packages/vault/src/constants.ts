import type { CryptoProvider } from '@memoirly/crypto';

export const VAULT_FORMAT_VERSION = 1;
export const RECORD_FORMAT_VERSION = 1;
export const RECORD_FORMAT_VERSION_V2 = 2;
export const BACKUP_FORMAT_VERSION = 1;
export const HEADER_KEY = 'header';
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const VAULT_ID_BYTES = 16;
export const SALT_BYTES = 16;
export const KEY_BYTES = 32;
/** Replaces the old fixed 5 MB gate. Still bounded: no unlimited imports. */
export const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
export const LEGACY_MAX_BACKUP_BYTES = 5 * 1024 * 1024;
/** Single encrypted record (and future attachment) ceiling. */
export const MAX_RECORD_BYTES = 25 * 1024 * 1024;
/** Streaming framing unit for large records and backups. */
export const BACKUP_CHUNK_BYTES = 1024 * 1024;

export const KDF_BOUNDS = {
  m: { min: 8192, max: 262144 },
  t: { min: 1, max: 10 },
  p: { min: 1, max: 8 },
} as const;

export interface VaultHeader {
  formatVersion: 1;
  vaultId: string;
  kdf: { m: number; t: number; p: number; hashLength: 32; salt: string };
  wrappedDek: string;
  wrappedDekRecovery: string;
}

export interface Entry {
  date: string;
  content: string;
  food: string;
  updatedAt: string;
  /** Stable opaque id for v2 records; absent on legacy one-per-day entries. */
  id?: string;
  title?: string;
  tags?: string[];
  category?: string;
  mood?: string;
  favourite?: boolean;
  pinned?: boolean;
  /** Record kind; absent means legacy `entry`. */
  kind?: string;
  /** Canonical body format; absent means legacy plain text. */
  contentFormat?: string;
  createdAt?: string;
}

export interface NewEntryInput {
  title?: string;
  content: string;
  contentFormat?: string;
  food?: string;
  tags?: string[];
  category?: string;
  mood?: string;
  favourite?: boolean;
  pinned?: boolean;
}

export const ENTRY_KIND = 'entry';
export const DRAFT_KIND = 'draft';
export const REVISION_KIND = 'revision';
export const TRASH_KIND = 'trash';
export const TEMPLATE_KIND = 'template';
/** All v2 record kinds the backup importer knows how to re-encrypt. */
export const ALL_RECORD_KINDS = [ENTRY_KIND, DRAFT_KIND, REVISION_KIND, TRASH_KIND, TEMPLATE_KIND] as const;
export const MAX_ENTRY_BODY_BYTES = 1_048_576;

export interface UnlockedKeys {
  vaultId: Uint8Array;
  content: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  food: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  metadata: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  idSubkey: Uint8Array;
}
