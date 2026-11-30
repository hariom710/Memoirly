import { describe, expect, it } from 'vitest';
import { HEADER_KEY, type VaultHeader } from '../src/constants.js';
import type { StoreOp, VaultStore } from '../src/store.js';

/** The same suite runs against every VaultStore implementation. */
export function storeContract(name: string, makeStore: () => VaultStore, makeHeader: () => Promise<VaultHeader>) {
  describe(`${name} store contract`, () => {
    it('stores and reads bytes without sharing the caller buffer', async () => {
      const store = makeStore();
      const bytes = new Uint8Array([1, 2, 3]);
      await store.putRecord('id-a', bytes);
      bytes[0] = 9;
      const read = await store.getRecord('id-a');
      expect(read).toEqual(new Uint8Array([1, 2, 3]));
      expect(await store.listRecordIds()).toEqual(['id-a']);
    });

    it('deletes records and keeps the header separate from the record list', async () => {
      const store = makeStore();
      await store.putRecord('id-b', new Uint8Array([4]));
      await store.putHeader(await makeHeader());
      expect(await store.listRecordIds()).toEqual(['id-b']);
      expect((await store.getHeader())?.formatVersion).toBe(1);
      await store.deleteRecord('id-b');
      expect(await store.listRecordIds()).toEqual([]);
      expect(await store.getRecord('id-b')).toBeNull();
    });

    it('commits a batch atomically', async () => {
      const store = makeStore();
      const ops: StoreOp[] = [
        { type: 'putRecord', id: 'batch-1', bytes: new Uint8Array([1]) },
        { type: 'putRecord', id: 'batch-2', bytes: new Uint8Array([2]) },
        { type: 'deleteRecord', id: 'batch-1' },
      ];
      await store.batch(ops);
      expect(await store.listRecordIds()).toEqual(['batch-2']);
    });

    it('leaves state unchanged when a batch fails midway', async () => {
      const store = makeStore();
      await store.putRecord('keep', new Uint8Array([7]));
      const before = await store.getRecord('keep');
      await expect(
        store.batch([
          { type: 'putRecord', id: 'new', bytes: new Uint8Array([8]) },
          { type: 'putHeader', header: { formatVersion: 2 } as unknown as VaultHeader },
        ]),
      ).rejects.toThrow();
      expect(await store.getRecord('keep')).toEqual(before);
      expect(await store.listRecordIds()).toEqual(['keep']);
      expect(await store.getHeader()).toBeNull();
    });

    it('does not expose the header as a record id', async () => {
      const store = makeStore();
      await store.putHeader(await makeHeader());
      expect(await store.listRecordIds()).not.toContain(HEADER_KEY);
    });
  });
}
