import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault } from '../src/index.js';

const PASSWORD = 'revision-restore-test-password';

describe('Phase 5G: revision restore preserves newer state', () => {
  it('snapshots the current entry as a new revision before restoring', async () => {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, PASSWORD);
    const created = await vault.createEntry('2026-06-01', {
      title: 'Original', content: 'first version', food: '', tags: [], category: '', mood: '',
      favourite: false, pinned: false, attachments: [],
    });
    await vault.updateEntry(created.id!, { content: 'second version' });
    const revisionsBefore = await vault.listRevisions(created.id!);
    expect(revisionsBefore).toHaveLength(1);

    await vault.restoreRevision(created.id!, revisionsBefore[0]!.id);

    const current = (await vault.listEntries()).find((item) => item.id === created.id!);
    expect(current?.content).toBe('first version');
    const revisionsAfter = await vault.listRevisions(created.id!);
    expect(revisionsAfter).toHaveLength(2);
    expect(revisionsAfter.some((revision) => revision.entry.content === 'second version')).toBe(true);
  });
});
