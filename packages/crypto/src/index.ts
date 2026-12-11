export { FORMAT_VERSION } from './format.js';
export { vector, argon2Kat, fromHex, toHex } from './fixtures.js';
export { DEFAULT_KDF, type KdfSettings } from './kdf.js';
export { toBase64Url, fromBase64Url, randomBytes, bufferSource } from './encoding.js';
export {
  createVaultWith,
  unlockVaultWith,
  unlockWithRecoveryWith,
  rewrapVaultWith,
  rewrapFromRecoveryWith,
  rewrapRecoveryKeyWith,
  createVault,
  unlockVault,
  unlockWithRecovery,
  rewrapVault,
  rewrapFromRecovery,
  rewrapRecoveryKey,
  deriveSubkeys,
  type SessionKeys,
  type VaultEnvelope,
  type CreatedVault,
} from './vault.js';
export {
  encryptStringWith,
  decryptStringWith,
  encryptJsonWith,
  decryptJsonWith,
  encryptString,
  decryptString,
  encryptJson,
  decryptJson,
} from './aes.js';
export { generateRecoveryKey, encodeRecoveryKey, decodeRecoveryKey } from './recovery.js';
export {
  setDefaultCryptoProvider,
  getCryptoProvider,
  type CryptoProvider,
  type AesGcmKey,
} from './provider.js';
