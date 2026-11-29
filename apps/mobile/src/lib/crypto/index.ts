import {
  setDefaultCryptoProvider,
  type CryptoProvider,
} from '@memoirly/crypto';
import { createNativeProvider } from './native-provider.js';

export function configureCrypto(provider: CryptoProvider = createNativeProvider()): void {
  setDefaultCryptoProvider(provider);
}

export {
  createVault,
  unlockVault,
  unlockWithRecovery,
  rewrapVault,
  rewrapRecoveryKey,
  encryptString,
  decryptString,
  type SessionKeys,
  type VaultEnvelope,
  type CreatedVault,
} from '@memoirly/crypto';
