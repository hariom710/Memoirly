import {
  createVault,
  decryptString,
  encryptString,
  rewrapFromRecovery,
  rewrapRecoveryKey,
  rewrapVault,
  setDefaultCryptoProvider,
  unlockVault,
  unlockWithRecovery,
} from '@memoirly/crypto';
import { createWebProvider } from './crypto/web-provider.js';

setDefaultCryptoProvider(createWebProvider());

const handlers = {
  createVault,
  unlockVault,
  unlockWithRecovery,
  rewrapVault,
  rewrapFromRecovery,
  rewrapRecoveryKey,
  encryptString,
  decryptString,
};

interface Request {
  id: number;
  method: keyof typeof handlers;
  args: unknown[];
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = async (event) => {
  const { id, method, args } = event.data;
  try {
    const handler = handlers[method] as ((...values: unknown[]) => Promise<unknown>) | undefined;
    if (!handler) throw new Error(`Unknown crypto method: ${String(method)}`);
    const value = await handler(...args);
    scope.postMessage({ id, ok: true, value });
  } catch (error) {
    scope.postMessage({ id, ok: false, error: error instanceof Error ? error.message : 'Crypto failed' });
  }
};
