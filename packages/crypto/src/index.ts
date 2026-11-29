export { FORMAT_VERSION } from './format.js';
export { DEFAULT_KDF, type KdfSettings } from './kdf.js';
export { toBase64Url, fromBase64Url, randomBytes } from './encoding.js';
export {
  createVault,
  unlockVault,
  unlockWithRecovery,
  rewrapVault,
  rewrapRecoveryKey,
  type SessionKeys,
  type VaultEnvelope,
  type CreatedVault,
} from './vault.js';
export {
  encryptString,
  decryptString,
  encryptJson,
  decryptJson,
} from './aes.js';
export { generateRecoveryKey, encodeRecoveryKey, decodeRecoveryKey } from './recovery.js';
