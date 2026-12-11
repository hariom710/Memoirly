import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, TRASH_KIND, createVault } from '../src/index.js';

const PASSWORD = 'retention-test-password-123';
const NOW = Date.parse('2026-12-11T12:00:00.000Z');
const DAY = 86_400_000;

async function trashedVault(deletedAt = new Date(NOW).toISOString()) {
  const store = new MemoryVaultStore();
  const vault = (await createVault(store, PASSWORD)).vault;
  const entry = await vault.createEntry('2026-07-01', { content: 'discardable' });
  await vault.moveToTrash(entry.id!);
  const row = (await vault.listTrash())[0]!;
  const encrypted = await vault.encryptRecordForStore(row.id, TRASH_KIND, { deletedAt, entry: row.entry });
  await vault.store.putRecord(row.id, encrypted.bytes);
  return { vault, id: row.id };
}

describe('trash retention with controlled clock', () => {
  it('zero-day retention removes a record deleted in the same millisecond', async () => {
    const { vault } = await trashedVault(new Date(NOW).toISOString());
    expect(await vault.pruneTrash(0, NOW)).toBe(1);
    expect(await vault.listTrash()).toHaveLength(0);
  });

  it('keeps records newer than the retention cutoff', async () => {
    const { vault } = await trashedVault(new Date(NOW).toISOString());
    expect(await vault.pruneTrash(1, NOW)).toBe(0);
    expect(await vault.listTrash()).toHaveLength(1);
  });

  it('removes records exactly at and beyond the cutoff', async () => {
    const exact = await trashedVault(new Date(NOW - DAY).toISOString());
    expect(await exact.vault.pruneTrash(1, NOW)).toBe(1);
    const expired = await trashedVault(new Date(NOW - 2 * DAY).toISOString());
    expect(await expired.vault.pruneTrash(1, NOW)).toBe(1);
  });

  it('never prunes non-deleted entries', async () => {
    const store = new MemoryVaultStore();
    const vault = (await createVault(store, PASSWORD)).vault;
    await vault.createEntry('2026-07-01', { content: 'keep me' });
    expect(await vault.pruneTrash(0, NOW)).toBe(0);
    expect(await vault.listEntries()).toHaveLength(1);
  });

  it('rejects invalid retention and does not touch another vault', async () => {
    const store = new MemoryVaultStore();
    const vault = (await createVault(store, PASSWORD)).vault;
    await expect(vault.pruneTrash(-1, NOW)).rejects.toThrow(/Invalid trash retention/);
    await expect(vault.pruneTrash(Number.NaN, NOW)).rejects.toThrow(/Invalid trash retention/);
    await expect(vault.pruneTrash(1, Number.NaN)).rejects.toThrow(/Invalid trash retention/);

    const other = await trashedVault(new Date(NOW - 2 * DAY).toISOString());
    expect(await vault.pruneTrash(0, NOW)).toBe(0);
    expect(await other.vault.listTrash()).toHaveLength(1);
  });
});
