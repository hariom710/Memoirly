import { fromBase64Url, toBase64Url } from './encoding.js';
import { openWith, sealWith } from './aes.js';
import { DEFAULT_KDF, type KdfSettings } from './kdf.js';
import {
  getCryptoProvider,
  type AesGcmKey,
  type CryptoProvider,
} from './provider.js';
import { decodeRecoveryKey, encodeRecoveryKey, generateRecoveryKey } from './recovery.js';

export interface VaultEnvelope {
  kdf: KdfSettings & { salt: string };
  wrappedDek: string;
  wrappedDekRecovery: string;
}

export interface SessionKeys {
  content: AesGcmKey;
  food: AesGcmKey;
  metadata: AesGcmKey;
}

export interface CreatedVault {
  envelope: VaultEnvelope;
  recoveryKey: string;
  keys: SessionKeys;
}

async function deriveSubkeys(provider: CryptoProvider, dekRaw: Uint8Array): Promise<SessionKeys> {
  const derive = async (label: string) => {
    const raw = await provider.hkdfSha256(
      dekRaw,
      new Uint8Array(0),
      new TextEncoder().encode(`memoirly/${label}/v1`),
      32,
    );
    return provider.importAesGcmKey(raw, false);
  };
  const [content, food, metadata] = await Promise.all([
    derive('content'),
    derive('food'),
    derive('metadata'),
  ]);
  return { content, food, metadata };
}

function kdfSettings(envelope: VaultEnvelope): KdfSettings {
  const { m, t, p, hashLength } = envelope.kdf;
  return { m, t, p, hashLength };
}

async function deriveKek(provider: CryptoProvider, password: string, envelope: VaultEnvelope) {
  const salt = envelope.kdf.salt;
  const settings = kdfSettings(envelope);
  const raw = await provider.argon2id(password, fromBase64Url(salt), settings);
  return provider.importAesGcmKey(raw, false);
}

export async function createVaultWith(provider: CryptoProvider, password: string): Promise<CreatedVault> {
  const salt = toBase64Url(provider.randomBytes(16));
  const envelopeBase = { kdf: { ...DEFAULT_KDF, salt } } as VaultEnvelope;
  const kek = await provider.argon2id(password, fromBase64Url(salt), DEFAULT_KDF).then((raw) =>
    provider.importAesGcmKey(raw, false),
  );
  const dekRaw = provider.randomBytes(32);
  const recoveryRaw = generateRecoveryKey(provider);
  const recoveryKek = await provider.importAesGcmKey(recoveryRaw, false);

  const [wrappedDek, wrappedDekRecovery, keys] = await Promise.all([
    sealWith(provider, kek, dekRaw),
    sealWith(provider, recoveryKek, dekRaw),
    deriveSubkeys(provider, dekRaw),
  ]);

  return {
    envelope: { ...envelopeBase, wrappedDek, wrappedDekRecovery },
    recoveryKey: encodeRecoveryKey(recoveryRaw),
    keys,
  };
}

export async function unlockVaultWith(
  provider: CryptoProvider,
  password: string,
  envelope: VaultEnvelope,
): Promise<SessionKeys> {
  const kek = await deriveKek(provider, password, envelope);
  return deriveSubkeys(provider, await openWith(provider, kek, envelope.wrappedDek));
}

export async function unlockWithRecoveryWith(
  provider: CryptoProvider,
  recoveryKey: string,
  envelope: VaultEnvelope,
): Promise<SessionKeys> {
  const kek = await provider.importAesGcmKey(decodeRecoveryKey(recoveryKey), false);
  return deriveSubkeys(provider, await openWith(provider, kek, envelope.wrappedDekRecovery));
}

export async function rewrapVaultWith(
  provider: CryptoProvider,
  currentPassword: string,
  newPassword: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; keys: SessionKeys }> {
  const currentKek = await deriveKek(provider, currentPassword, envelope);
  const dekRaw = await openWith(provider, currentKek, envelope.wrappedDek);
  const settings = kdfSettings(envelope);
  const salt = toBase64Url(provider.randomBytes(16));
  const newKek = await provider
    .argon2id(newPassword, fromBase64Url(salt), settings)
    .then((raw) => provider.importAesGcmKey(raw, false));

  const [wrappedDek, keys] = await Promise.all([
    sealWith(provider, newKek, dekRaw),
    deriveSubkeys(provider, dekRaw),
  ]);
  return {
    envelope: {
      kdf: { ...settings, salt },
      wrappedDek,
      wrappedDekRecovery: envelope.wrappedDekRecovery,
    },
    keys,
  };
}

/** Rewrap the same DEK from a verified recovery key to a new password. */
export async function rewrapFromRecoveryWith(
  provider: CryptoProvider,
  recoveryKey: string,
  newPassword: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; keys: SessionKeys }> {
  const recoveryKek = await provider.importAesGcmKey(decodeRecoveryKey(recoveryKey), false);
  const dekRaw = await openWith(provider, recoveryKek, envelope.wrappedDekRecovery);
  const settings = kdfSettings(envelope);
  const salt = toBase64Url(provider.randomBytes(16));
  const newKek = await provider
    .argon2id(newPassword, fromBase64Url(salt), settings)
    .then((raw) => provider.importAesGcmKey(raw, false));
  const [wrappedDek, keys] = await Promise.all([
    sealWith(provider, newKek, dekRaw),
    deriveSubkeys(provider, dekRaw),
  ]);
  return {
    envelope: { kdf: { ...settings, salt }, wrappedDek, wrappedDekRecovery: envelope.wrappedDekRecovery },
    keys,
  };
}

export async function rewrapRecoveryKeyWith(
  provider: CryptoProvider,
  password: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; recoveryKey: string }> {
  const kek = await deriveKek(provider, password, envelope);
  const dekRaw = await openWith(provider, kek, envelope.wrappedDek);
  const recoveryRaw = generateRecoveryKey(provider);
  const recoveryKek = await provider.importAesGcmKey(recoveryRaw, false);
  return {
    envelope: {
      ...envelope,
      wrappedDekRecovery: await sealWith(provider, recoveryKek, dekRaw),
    },
    recoveryKey: encodeRecoveryKey(recoveryRaw),
  };
}

export const createVault = (password: string): Promise<CreatedVault> =>
  createVaultWith(getCryptoProvider(), password);

export const unlockVault = (password: string, envelope: VaultEnvelope): Promise<SessionKeys> =>
  unlockVaultWith(getCryptoProvider(), password, envelope);

export const unlockWithRecovery = (recoveryKey: string, envelope: VaultEnvelope): Promise<SessionKeys> =>
  unlockWithRecoveryWith(getCryptoProvider(), recoveryKey, envelope);

export const rewrapVault = (
  currentPassword: string,
  newPassword: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; keys: SessionKeys }> =>
  rewrapVaultWith(getCryptoProvider(), currentPassword, newPassword, envelope);

export const rewrapFromRecovery = (
  recoveryKey: string,
  newPassword: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; keys: SessionKeys }> =>
  rewrapFromRecoveryWith(getCryptoProvider(), recoveryKey, newPassword, envelope);

export const rewrapRecoveryKey = (
  password: string,
  envelope: VaultEnvelope,
): Promise<{ envelope: VaultEnvelope; recoveryKey: string }> =>
  rewrapRecoveryKeyWith(getCryptoProvider(), password, envelope);

export { deriveSubkeys };
