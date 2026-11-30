import { concatBytes, fromBase64Url } from '@memoirly/crypto/encoding';
import {
  IV_BYTES,
  KDF_BOUNDS,
  RECORD_FORMAT_VERSION,
  RECORD_FORMAT_VERSION_V2,
  SALT_BYTES,
  TAG_BYTES,
  VAULT_FORMAT_VERSION,
  VAULT_ID_BYTES,
  type VaultHeader,
} from './constants.js';

const b64url = /^[A-Za-z0-9_-]*$/;

export function assertBase64Url(value: string, label: string): void {
  if (!b64url.test(value)) throw new Error(`Invalid ${label}`);
}

/** AAD binds the format version, vault id and record id; records cannot be swapped. */
export function recordAad(vaultId: Uint8Array, recordId: Uint8Array): Uint8Array {
  return concatBytes(new Uint8Array([RECORD_FORMAT_VERSION]), vaultId, recordId);
}

/** v2 AAD also binds the record kind so entry/revision/draft blobs cannot be swapped. */
export function recordAadV2(vaultId: Uint8Array, recordId: Uint8Array, kind: string): Uint8Array {
  return concatBytes(
    new Uint8Array([RECORD_FORMAT_VERSION_V2]),
    vaultId,
    recordId,
    new TextEncoder().encode(kind),
  );
}

export function encodeRecord(iv: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  if (iv.length !== IV_BYTES) throw new Error('Wrong IV length');
  if (ciphertext.length < TAG_BYTES) throw new Error('Ciphertext too short');
  return concatBytes(new Uint8Array([RECORD_FORMAT_VERSION]), iv, ciphertext);
}

export function encodeRecordV2(iv: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  if (iv.length !== IV_BYTES) throw new Error('Wrong IV length');
  if (ciphertext.length < TAG_BYTES) throw new Error('Ciphertext too short');
  return concatBytes(new Uint8Array([RECORD_FORMAT_VERSION_V2]), iv, ciphertext);
}

export function decodeRecord(bytes: Uint8Array): {
  iv: Uint8Array;
  ciphertext: Uint8Array;
  version: number;
} {
  const version = bytes[0];
  if (version !== RECORD_FORMAT_VERSION && version !== RECORD_FORMAT_VERSION_V2) {
    throw new Error(`Unsupported record version: ${String(version)}`);
  }
  if (bytes.length < 1 + IV_BYTES + TAG_BYTES) throw new Error('Truncated record');
  return {
    iv: bytes.slice(1, 1 + IV_BYTES),
    ciphertext: bytes.slice(1 + IV_BYTES),
    version,
  };
}

export function decodeWrappedBlob(blob: string): { iv: Uint8Array; ciphertext: Uint8Array } {
  assertBase64Url(blob, 'wrapped key');
  const bytes = fromBase64Url(blob);
  if (bytes[0] !== VAULT_FORMAT_VERSION) throw new Error(`Unsupported wrapped key version: ${String(bytes[0])}`);
  if (bytes.length < 1 + IV_BYTES + TAG_BYTES) throw new Error('Truncated wrapped key');
  return { iv: bytes.slice(1, 1 + IV_BYTES), ciphertext: bytes.slice(1 + IV_BYTES) };
}

export function validateHeader(value: unknown): VaultHeader {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid vault header');
  const h = value as Partial<VaultHeader>;
  if (h.formatVersion !== VAULT_FORMAT_VERSION) throw new Error(`Unsupported vault format version: ${String(h.formatVersion)}`);
  if (typeof h.vaultId !== 'string' || !b64url.test(h.vaultId) || fromBase64Url(h.vaultId).length !== VAULT_ID_BYTES) {
    throw new Error('Invalid vault id');
  }
  if (typeof h.wrappedDek !== 'string' || typeof h.wrappedDekRecovery !== 'string') {
    throw new Error('Invalid wrapped keys');
  }
  assertBase64Url(h.wrappedDek, 'wrapped DEK');
  assertBase64Url(h.wrappedDekRecovery, 'wrapped recovery DEK');
  decodeWrappedBlob(h.wrappedDek);
  decodeWrappedBlob(h.wrappedDekRecovery);
  const kdf = h.kdf;
  if (typeof kdf !== 'object' || kdf === null) throw new Error('Invalid KDF parameters');
  for (const key of ['m', 't', 'p'] as const) {
    const n = kdf[key];
    if (!Number.isInteger(n) || n < KDF_BOUNDS[key].min || n > KDF_BOUNDS[key].max) {
      throw new Error(`KDF ${key} out of range`);
    }
  }
  if (kdf.hashLength !== 32) throw new Error('Invalid KDF hash length');
  if (typeof kdf.salt !== 'string' || !b64url.test(kdf.salt) || fromBase64Url(kdf.salt).length !== SALT_BYTES) {
    throw new Error('Invalid KDF salt');
  }
  return h as VaultHeader;
}

export function parseHeader(text: string): VaultHeader {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Vault header is not valid JSON');
  }
  return validateHeader(json);
}
