import { describe, expect, it } from 'vitest';
import { MAX_BACKUP_BYTES, MemoryVaultStore, createVault, parseBackup } from '../src/index.js';
import { deterministicProvider } from './deterministic.js';
import { VECTORS } from './vectors.js';

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

describe('fixed format vectors', () => {
  it('produces byte-identical headers, records and backups', async () => {
    const provider = deterministicProvider();
    const store = new MemoryVaultStore();
    const { vault, recoveryKey } = await createVault(store, VECTORS.password, provider);
    await vault.writeEntry(VECTORS.date, VECTORS.content, VECTORS.food, VECTORS.updatedAt);
    const header = (await store.getHeader())!;
    expect(header.vaultId).toBe(VECTORS.vaultId);
    expect(header.kdf.salt).toBe(VECTORS.salt);
    expect(header.wrappedDek).toBe(VECTORS.wrappedDek);
    expect(header.wrappedDekRecovery).toBe(VECTORS.wrappedDekRecovery);
    expect(recoveryKey).toBe(VECTORS.recoveryKey);

    const id = await vault.recordId(VECTORS.date);
    expect(id).toBe(VECTORS.recordId);
    expect(hex((await vault.encryptedRecord(id))!)).toBe(VECTORS.recordHex);

    const backup = parseBackup(await vault.exportBackup(), MAX_BACKUP_BYTES);
    expect(backup.records[id]).toBe(VECTORS.backupRecord);
    expect(backup.integrity).toBe(VECTORS.backupIntegrity);
  });
});
