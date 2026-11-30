import type { CryptoProvider } from '@memoirly/crypto';

export const VAULT_FORMAT_VERSION = 1;
export const RECORD_FORMAT_VERSION = 1;
export const BACKUP_FORMAT_VERSION = 1;
export const HEADER_KEY = 'header';
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const VAULT_ID_BYTES = 16;
export const SALT_BYTES = 16;
export const KEY_BYTES = 32;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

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
}

export interface UnlockedKeys {
  vaultId: Uint8Array;
  content: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  food: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  metadata: Awaited<ReturnType<CryptoProvider['importAesGcmKey']>>;
  idSubkey: Uint8Array;
}
