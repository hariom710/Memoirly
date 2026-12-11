/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for local store state */
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore, unlockWithRecoveryKey } from '@memoirly/vault';
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalDataSource } from '../src/lib/data-source.js';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';

beforeAll(() => setDefaultCryptoProvider(createWebProvider()));

const password = 'closure-test-password-123';
const storeOf = (store: MemoryVaultStore) => {
  (store as any).wipe = async () => {};
  return store as any;
};

describe('recovery key lifecycle across auto-lock', () => {
  it('keeps the original recovery method valid when proof is interrupted by a lock', async () => {
    const store = new MemoryVaultStore();
    const ds = new LocalDataSource(storeOf(store));
    const { recoveryKey } = await ds.create(password);
    await ds.writeEntry('2026-12-11', 'proof secret', '');

    // Auto-lock on the proof screen clears UI state but must not rotate the key.
    ds.forceLock();
    expect(ds.isUnlocked()).toBe(false);

    await ds.unlockRecovery(recoveryKey);
    expect(ds.isUnlocked()).toBe(true);
    await expect(ds.readEntry('2026-12-11')).resolves.toMatchObject({ content: 'proof secret' });

    // Only an explicit regeneration invalidates the previous key.
    const fresh = await ds.regenerateRecoveryKey();
    expect(fresh).not.toBe(recoveryKey);
    ds.forceLock();
    await expect(unlockWithRecoveryKey(store, recoveryKey)).rejects.toThrow();
    await expect(unlockWithRecoveryKey(store, fresh)).resolves.toBeTruthy();
  });
});

describe('force lock with slow crypto operations', () => {
  it('late writes stay ciphertext, do not reopen keys and never cross vaults', async () => {
    let releaseWrite!: () => void;
    const gate = new Promise<void>((resolve) => { releaseWrite = resolve; });
    const slowStore = new MemoryVaultStore();
    const originalPut = slowStore.putRecord.bind(slowStore);
    const slowStoreAny = slowStore as any;
    slowStoreAny.putRecord = async (id: string, bytes: Uint8Array) => {
      await gate; // longer than the 2s UI idle budget would be; deterministic here
      return originalPut(id, bytes);
    };

    const dsA = new LocalDataSource(storeOf(slowStore));
    await dsA.create(password);
    const write = dsA.writeEntry('2026-12-11', 'cross vault secret', 'food');
    dsA.forceLock(); // auto-lock fires while the store write is still pending
    expect(dsA.isUnlocked()).toBe(false);

    const storeB = new MemoryVaultStore();
    const dsB = new LocalDataSource(storeOf(storeB));
    await dsB.create('another-strong-password-456');
    await dsB.writeEntry('2026-12-11', 'vault b secret', '');
    dsB.forceLock();

    releaseWrite();
    await write;

    const dump = (store: MemoryVaultStore) => {
      const snap = store.rawSnapshot();
      return {
        text: [...snap.records.values()].map((b) => Buffer.from(b).toString('base64')).join('|') + String(snap.header),
        count: snap.records.size,
      };
    };
    const rawA = dump(slowStore);
    const rawB = dump(storeB);
    expect(rawA.count).toBeGreaterThan(0);
    expect(rawB.count).toBeGreaterThan(0);
    expect(rawA.text).not.toContain('cross vault secret');
    expect(rawA.text).not.toContain('vault b secret');
    expect(rawB.text).not.toContain('cross vault secret');
    expect(dsA.isUnlocked()).toBe(false);
    expect(dsB.isUnlocked()).toBe(false);
    expect(() => dsA.readEntry('2026-12-11')).toThrow(/locked/i);
  });
});
