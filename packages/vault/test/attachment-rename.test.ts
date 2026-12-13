import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, unlockWithPassword, type Vault } from '../src/index.js';

const PASSWORD = 'attachment-rename-test-password';
const DATE = '2026-06-01';

async function setup() {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, PASSWORD);
  return { store, vault };
}

async function attach(vault: Vault, name: string) {
  const created = await vault.createAttachment(DATE, name, 3, 'text/plain');
  await vault.createChunk(created.id, 0, 1, new Uint8Array([1, 2, 3]), `${name}-0`);
  await vault.bindAttachmentManifest(created.id, 1);
  return created;
}

describe('Phase 5D.3: encrypted attachment rename', () => {
  it('renames the encrypted manifest while preserving chunk bytes and hashes', async () => {
    const { vault } = await setup();
    const created = await attach(vault, 'old.txt');
    const renamed = await vault.renameAttachment(created.id, 'new.txt');

    expect(renamed.value.name).toBe('new.txt');
    expect((await vault.getAttachment(created.id)).value.name).toBe('new.txt');
    expect(Array.from(await vault.reconstructAttachment(created.id))).toEqual([1, 2, 3]);
    expect(await vault.listChunks(created.id)).toHaveLength(1);
  });

  it('rejects empty names and persists the new name after relock', async () => {
    const { store, vault } = await setup();
    const created = await attach(vault, 'old.txt');
    await expect(vault.renameAttachment(created.id, '  ')).rejects.toThrow(/Invalid attachment name/);
    await vault.renameAttachment(created.id, 'new.txt');
    vault.lock();
    const unlocked = await unlockWithPassword(store, PASSWORD);
    expect((await unlocked.listAttachments()).find((item) => item.id === created.id)?.value.name).toBe('new.txt');
  });

  it('cannot rename an attachment owned by a different vault', async () => {
    const first = await setup();
    const second = await setup();
    const foreign = await attach(first.vault, 'secret.txt');
    await expect(second.vault.renameAttachment(foreign.id, 'hijack.txt')).rejects.toThrow();
  });
});
