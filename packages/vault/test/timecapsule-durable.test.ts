import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, parseBackup, importBackup, ENTRY_KIND, TIMECAPSULE_KIND } from '../src/index.js';

const PASSWORD = 'a-strong-test-password-123';

async function fresh() {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, PASSWORD);
  return { vault, store };
}

describe('Time Capsule durable + restricted opening', () => {
  it('rejects premature opening (application-level restriction)', async () => {
    const { vault } = await fresh();
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 'future', content: 'secret', openingDate: '2999-01-01' });
    await expect(vault.openTimeCapsule(cap.id!)).rejects.toThrow(/not ready/i);
    expect((await vault.listEntries()).length).toBe(0);
    expect(cap.kind).toBe(TIMECAPSULE_KIND);
  });

  it('recovers from interrupted write: no duplicate entry after restart', async () => {
    const { vault, store } = await fresh();
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 't', content: 'letter', openingDate: '2020-01-01' });
    const openedId = await (vault as unknown as { openedEntryId: (id: string) => Promise<string> }).openedEntryId(cap.id!);
    // Simulate interrupted write: entry written, marker not yet written.
    await (vault as unknown as { putV2: (id: string, kind: string, value: unknown) => Promise<void> }).putV2(openedId, ENTRY_KIND, {
      id: openedId, kind: ENTRY_KIND, date: cap.date, content: cap.content, title: cap.title, attachments: cap.attachments, updatedAt: new Date().toISOString(),
    });
    expect((await vault.listEntries()).length).toBe(1);
    // Restart: new Vault instance on same encrypted store
    const { unlockWithPassword } = await import('../src/index.js');
    const restarted = await unlockWithPassword(store, PASSWORD);
    await restarted.openTimeCapsule(cap.id!);
    await restarted.openTimeCapsule(cap.id!); // retry: idempotent
    expect((await restarted.listEntries()).length).toBe(1);
    const opened = (await restarted.listTimeCapsules()).find((c) => c.id === cap.id)!;
    expect(opened.openedAt).toBeTruthy();
    expect(opened.openedEntryId).toBe(openedId);
    expect((await restarted.listEntries())[0]!.attachments).toEqual(cap.attachments);
  });

  it('trash, restore and permanent deletion preserve capsules + identity', async () => {
    const { vault } = await fresh();
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 'trash me', content: 'x', openingDate: '2999-01-01' });
    const trashId = await vault.moveToTrash(cap.id!);
    expect((await vault.listTimeCapsules()).some((c) => c.id === cap.id)).toBe(false);
    const restored = await vault.restoreFromTrash(trashId);
    expect(restored.kind).toBe(TIMECAPSULE_KIND);
    expect((await vault.listTimeCapsules()).some((c) => c.id === cap.id)).toBe(true);
    const second = await vault.moveToTrash(cap.id!);
    await vault.permanentlyDeleteTrash(second);
    expect((await vault.listTimeCapsules()).some((c) => c.id === cap.id)).toBe(false);
  });

  it('encrypted backup restores capsules', async () => {
    const { vault } = await fresh();
    await vault.createTimeCapsule('2026-06-01', { title: 'backup cap', content: 'secret letter', openingDate: '2999-01-01' });
    const text = await vault.exportBackup();
    expect(text).not.toContain('secret letter');
    const target = (await fresh()).vault;
    await importBackup(parseBackup(text, 512 * 1024 * 1024), target, PASSWORD);
    const restored = await target.listTimeCapsules();
    expect(restored.some((c) => c.title === 'backup cap')).toBe(true);
  });

  it('edit updates encrypted capsule fields', async () => {
    const { vault } = await fresh();
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 'a', content: 'b', openingDate: '2999-01-01' });
    const updated = await vault.updateTimeCapsule(cap.id!, { title: ' edited ', content: '# letter', openingDate: '2999-01-02' });
    expect(updated.title).toBe(' edited ');
    expect(updated.openingDate).toBe('2999-01-02');
    expect((await vault.listTimeCapsules())[0]!.content).toBe('# letter');
    await expect(vault.updateTimeCapsule(cap.id!, { openingDate: 'not-a-date' })).rejects.toThrow();
  });
});
