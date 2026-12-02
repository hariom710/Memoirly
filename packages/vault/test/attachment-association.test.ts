import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault } from '../src/index.js';

/** Phase 4B: entries persist attachment ids; edits preserve and de-duplicate them. */
describe('entry-to-attachment association (vault)', () => {
  const password = 'association-test-password-123';

  async function setup() {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, password);
    return { store, vault };
  }

  it('createEntry persists attachment ids and listEntries returns them', async () => {
    const { vault } = await setup();
    const a = await vault.createAttachment('2026-06-01', 'a.txt', 1, 'text/plain');
    const b = await vault.createAttachment('2026-06-01', 'b.txt', 1, 'text/plain');
    const entry = await vault.createEntry('2026-06-01', {
      content: 'entry with files', attachments: [a.id, b.id],
    });
    const listed = await vault.listEntries('2026-06-01');
    expect(listed.find((e) => e.id === entry.id)?.attachments).toEqual([a.id, b.id]);
  });

  it('updateEntry preserves attachment ids when patching content', async () => {
    const { vault } = await setup();
    const a = await vault.createAttachment('2026-06-01', 'a.txt', 1, 'text/plain');
    const entry = await vault.createEntry('2026-06-01', { content: 'before', attachments: [a.id] });
    const updated = await vault.updateEntry(entry.id!, { content: 'after' });
    expect(updated.attachments).toEqual([a.id]);
    expect((await vault.listEntries('2026-06-01')).find((e) => e.id === entry.id)?.content).toBe('after');
  });

  it('moveToTrash and restoreFromTrash preserve attachment associations', async () => {
    const { vault } = await setup();
    const a = await vault.createAttachment('2026-06-01', 'a.txt', 1, 'text/plain');
    const entry = await vault.createEntry('2026-06-01', { content: 'x', attachments: [a.id] });
    const trashId = await vault.moveToTrash(entry.id!);
    const restored = await vault.restoreFromTrash(trashId);
    expect(restored.attachments).toEqual([a.id]);
    expect((await vault.getAttachment(a.id)).value.name).toBe('a.txt');
  });

  it('backup restore preserves entry-to-attachment associations', async () => {
    const { vault } = await setup();
    const a = await vault.createAttachment('2026-06-01', 'a.txt', 1, 'text/plain');
    await vault.createEntry('2026-06-01', { content: 'x', attachments: [a.id] });
    const { parseBackup, importBackup } = await import('../src/index.js');
    const backup = parseBackup(await vault.exportBackup(), 512 * 1024 * 1024);

    const freshStore = new MemoryVaultStore();
    const fresh = await createVault(freshStore, password);
    await importBackup(backup, fresh.vault, password);
    const restored = await fresh.vault.listEntries('2026-06-01');
    expect(restored[0]?.attachments).toEqual([a.id]);
    expect((await fresh.vault.getAttachment(a.id)).value.name).toBe('a.txt');
  });
});
