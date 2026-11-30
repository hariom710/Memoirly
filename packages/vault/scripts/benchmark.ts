import type { CryptoProvider } from '@memoirly/crypto';
import { createNodeProvider } from '@memoirly/crypto/node-provider';
import { MemoryVaultStore, createVault } from '../src/index.js';

const base = createNodeProvider();
let counter = 0;
const deterministic: CryptoProvider = {
  ...base,
  name: 'deterministic-benchmark',
  randomBytes(length: number) {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) out[i] = (counter++ % 251) + 1;
    return out;
  },
};

const start = Date.now();
const store = new MemoryVaultStore();
const { vault } = await createVault(store, 'benchmark-password-123', deterministic);
const startWrite = performance.now();
for (let i = 0; i < 3650; i += 1) {
  const date = new Date(Date.UTC(2016, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
  await vault.writeEntry(date, `entry ${i} with a short diary line`, `food ${i}`);
}
const writeMs = performance.now() - startWrite;
const startRead = performance.now();
const dates = await vault.listDates();
const readMs = performance.now() - startRead;
console.log(`records=${dates.length} write_ms=${writeMs.toFixed(0)} decrypt_all_ms=${readMs.toFixed(0)} total_ms=${Date.now() - start}`);
