import { HEADER_KEY, type VaultHeader } from './constants.js';
import type { StoreOp, VaultStore } from './store.js';

export interface ContractResult {
  name: string;
  ok: boolean;
  detail?: string;
}

/** The same checks run in Node tests and in local-mode diagnostics. */
export async function runStoreContract(store: VaultStore, header: VaultHeader): Promise<ContractResult[]> {
  const results: ContractResult[] = [];
  const check = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); results.push({ name, ok: true }); }
    catch (error) { results.push({ name, ok: false, detail: String(error) }); }
  };

  await check('put/get returns a copy', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    await store.putRecord('contract-1', bytes);
    bytes[0] = 9;
    const read = await store.getRecord('contract-1');
    if (!read || read[0] !== 1) throw new Error('bytes were shared or lost');
  });
  await check('delete and list', async () => {
    await store.deleteRecord('contract-1');
    const ids = await store.listRecordIds();
    if (ids.includes('contract-1')) throw new Error('record still listed');
  });
  await check('header stored separately', async () => {
    await store.putHeader(header);
    const read = await store.getHeader();
    if (read?.formatVersion !== 1) throw new Error('header missing');
    if ((await store.listRecordIds()).includes(HEADER_KEY)) throw new Error('header leaked into records');
  });
  await check('batch commits', async () => {
    const ops: StoreOp[] = [
      { type: 'putRecord', id: 'contract-2', bytes: new Uint8Array([1]) },
      { type: 'putRecord', id: 'contract-3', bytes: new Uint8Array([2]) },
    ];
    await store.batch(ops);
    const ids = await store.listRecordIds();
    if (!ids.includes('contract-2') || !ids.includes('contract-3')) throw new Error('batch not committed');
  });
  await check('failed batch leaves state unchanged', async () => {
    const before = (await store.listRecordIds()).slice();
    let threw = false;
    try {
      await store.batch([
        { type: 'putRecord', id: 'contract-4', bytes: new Uint8Array([3]) },
        { type: 'putHeader', header: { formatVersion: 2 } as unknown as VaultHeader },
      ]);
    } catch { threw = true; }
    if (!threw) throw new Error('invalid header was accepted');
    const after = await store.listRecordIds();
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('partial batch committed');
  });
  return results;
}
