import type { LocalDataSource } from './data-source.js';

/** Vault deletion transition: invalidate UI before wiping, never after a possible failure. */
export async function deleteVaultSession(
  ds: Pick<LocalDataSource, 'waitForIdle' | 'forceLock' | 'wipe'>,
  isCurrent: (gen: number) => boolean,
  hooks: {
    invalidate: () => number;
    onLocked: () => void;
    onSuccess: () => void;
    onError: (message: string) => void;
  },
  waitMs = 2000,
): Promise<void> {
  const gen = hooks.invalidate();
  hooks.onLocked();
  try {
    try { await ds.waitForIdle(waitMs); } catch { /* force below */ }
    if (!isCurrent(gen)) return;
    ds.forceLock();
    await ds.wipe();
    if (!isCurrent(gen)) return;
    hooks.onSuccess();
  } catch (error) {
    // BlobStore.clear deletes record-by-record, so a failure can be partial.
    if (isCurrent(gen)) hooks.onError(`Could not delete the vault: ${String(error)}. The vault is locked; some records may already have been removed. Restore from an encrypted backup before trying again.`);
  }
}
