import type {
  AesGcmKey,
  CreatedVault,
  SessionKeys,
  VaultEnvelope,
} from '@memoirly/crypto';

type WorkerMethod =
  | 'createVault'
  | 'unlockVault'
  | 'unlockWithRecovery'
  | 'rewrapVault'
  | 'rewrapFromRecovery'
  | 'rewrapRecoveryKey'
  | 'encryptString'
  | 'decryptString';

interface Reply {
  id: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

const worker = new Worker(new URL('./crypto.worker.ts', import.meta.url), { type: 'module' });
let nextId = 0;
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

worker.addEventListener('message', (event: MessageEvent<Reply>) => {
  const { id, ok, value, error } = event.data;
  const call = pending.get(id);
  if (!call) return;
  pending.delete(id);
  if (ok) call.resolve(value);
  else call.reject(new Error(error ?? 'Crypto operation failed'));
});

function call<T>(method: WorkerMethod, ...args: unknown[]): Promise<T> {
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    worker.postMessage({ id, method, args });
  });
}

export const createVault = (password: string) => call<CreatedVault>('createVault', password);
export const unlockVault = (password: string, envelope: VaultEnvelope) =>
  call<SessionKeys>('unlockVault', password, envelope);
export const unlockWithRecovery = (recoveryKey: string, envelope: VaultEnvelope) =>
  call<SessionKeys>('unlockWithRecovery', recoveryKey, envelope);
export const rewrapVault = (current: string, next: string, envelope: VaultEnvelope) =>
  call<{ envelope: VaultEnvelope; keys: SessionKeys }>('rewrapVault', current, next, envelope);
export const rewrapFromRecovery = (recoveryKey: string, next: string, envelope: VaultEnvelope) =>
  call<{ envelope: VaultEnvelope; keys: SessionKeys }>('rewrapFromRecovery', recoveryKey, next, envelope);
export const rewrapRecoveryKey = (password: string, envelope: VaultEnvelope) =>
  call<{ envelope: VaultEnvelope; recoveryKey: string }>('rewrapRecoveryKey', password, envelope);
export const encryptString = (key: AesGcmKey, value: string) =>
  call<string>('encryptString', key, value);
export const decryptString = (key: AesGcmKey, blob: string) =>
  call<string>('decryptString', key, blob);
