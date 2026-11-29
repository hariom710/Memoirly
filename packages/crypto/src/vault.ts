import { bufferSource, randomBytes, toBase64Url } from './encoding.js';
import { decodeBlob, encodeBlob, IV_BYTES } from './format.js';
import { DEFAULT_KDF, deriveKek, type KdfSettings } from './kdf.js';
import { decodeRecoveryKey, encodeRecoveryKey, generateRecoveryKey } from './recovery.js';

export interface VaultEnvelope {
  kdf: KdfSettings & { salt: string };
  wrappedDek: string;
  wrappedDekRecovery: string;
}

export interface SessionKeys {
  content: CryptoKey;
  food: CryptoKey;
  metadata: CryptoKey;
}

export interface CreatedVault {
  envelope: VaultEnvelope;
  recoveryKey: string;
  keys: SessionKeys;
}

async function importRawKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', bufferSource(raw), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function sealRaw(key: CryptoKey, raw: Uint8Array): Promise<string> {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bufferSource(iv) }, key, bufferSource(raw));
  return encodeBlob(iv, new Uint8Array(ciphertext));
}

async function openRaw(key: CryptoKey, blob: string): Promise<Uint8Array> {
  const { iv, ciphertext } = decodeBlob(blob);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bufferSource(iv) }, key, bufferSource(ciphertext));
  return new Uint8Array(plaintext);
}

/** Split one high-entropy DEK into purpose-bound, non-extractable AES-256-GCM keys. */
async function deriveSubkeys(dekRaw: Uint8Array): Promise<SessionKeys> {
  const baseKey = await crypto.subtle.importKey('raw', bufferSource(dekRaw), 'HKDF', false, [
    'deriveKey',
  ]);
  const derive = (info: string) =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: bufferSource(new Uint8Array(0)),
        info: bufferSource(new TextEncoder().encode(info)),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  const [content, food, metadata] = await Promise.all([
    derive('memoirly/content/v1'),
    derive('memoirly/food/v1'),
    derive('memoirly/metadata/v1'),
  ]);
  if (!content || !food || !metadata) throw new Error('Subkey derivation failed');
  return { content, food, metadata };
}

export async function createVault(password: string): Promise<CreatedVault> {
  const salt = toBase64Url(randomBytes(16));
  const kek = await deriveKek(password, salt, DEFAULT_KDF);
  const dekRaw = randomBytes(32);
  const recoveryRaw = generateRecoveryKey();
  const recoveryKek = await importRawKey(recoveryRaw);

  const [wrappedDek, wrappedDekRecovery, keys] = await Promise.all([
    sealRaw(kek, dekRaw),
    sealRaw(recoveryKek, dekRaw),
    deriveSubkeys(dekRaw),
  ]);

  return {
    envelope: {
      kdf: { ...DEFAULT_KDF, salt },
      wrappedDek,
      wrappedDekRecovery,
    },
    recoveryKey: encodeRecoveryKey(recoveryRaw),
    keys,
  };
}

export async function unlockVault(
  password: string,
  envelope: VaultEnvelope,
): Promise<SessionKeys> {
  const { salt, ...settings } = envelope.kdf;
  const kek = await deriveKek(password, salt, settings);
  return deriveSubkeys(await openRaw(kek, envelope.wrappedDek));
}

export async function unlockWithRecovery(
  recoveryKey: string,
  envelope: VaultEnvelope,
): Promise<SessionKeys> {
  const kek = await importRawKey(decodeRecoveryKey(recoveryKey));
  return deriveSubkeys(await openRaw(kek, envelope.wrappedDekRecovery));
}

/** Password change re-wraps the DEK with a fresh salt; encrypted entries never change. */
export async function rewrapVault(
  currentPassword: string,
  newPassword: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; keys: SessionKeys }> {
  const { salt, ...settings } = envelope.kdf;
  const currentKek = await deriveKek(currentPassword, salt, settings);
  const dekRaw = await openRaw(currentKek, envelope.wrappedDek);

  const newSalt = toBase64Url(randomBytes(16));
  const newKek = await deriveKek(newPassword, newSalt, settings);
  const [wrappedDek, keys] = await Promise.all([
    sealRaw(newKek, dekRaw),
    deriveSubkeys(dekRaw),
  ]);

  return {
    envelope: {
      kdf: { ...settings, salt: newSalt },
      wrappedDek,
      wrappedDekRecovery: envelope.wrappedDekRecovery,
    },
    keys,
  };
}

export async function rewrapRecoveryKey(
  password: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; recoveryKey: string }> {
  const { salt, ...settings } = envelope.kdf;
  const kek = await deriveKek(password, salt, settings);
  const dekRaw = await openRaw(kek, envelope.wrappedDek);
  const recoveryRaw = generateRecoveryKey();
  const recoveryKek = await importRawKey(recoveryRaw);
  return {
    envelope: {
      ...envelope,
      wrappedDekRecovery: await sealRaw(recoveryKek, dekRaw),
    },
    recoveryKey: encodeRecoveryKey(recoveryRaw),
  };
}
