import { describe, expect, it } from 'vitest';
import {
  MAX_BACKUP_BYTES,
  MemoryVaultStore,
  createVault,
  exportReadable,
  importBackup,
  parseBackup,
  previewBackup,
  unlockWithPassword,
} from '../src/index.js';

const password = 'a-strong-test-password-123';
const date = '2026-02-10';

async function seeded() {
  const store = new MemoryVaultStore();
  return { store, ...(await createVault(store, password)) };
}

describe('v2 journal records', () => {
  it('keeps multiple entries per day with titles, tags and flags', async () => {
    const { vault } = await seeded();
    const morning = await vault.createEntry(date, {
      title: 'Morning',
      content: 'first secret thought',
      tags: ['gratitude'],
      favourite: true,
    });
    const evening = await vault.createEntry(date, {
      title: 'Evening',
      content: 'second secret thought',
      mood: 'calm',
      pinned: true,
    });
    expect(morning.id).not.toBe(evening.id);

    const all = await vault.listEntries(date);
    expect(all).toHaveLength(2);
    expect(all.map((entry) => entry.title)).toEqual(expect.arrayContaining(['Morning', 'Evening']));
    expect(await vault.listDates()).toEqual([date]);
    expect((await vault.searchEntries('SECRET thought')).map((entry) => entry.title).sort()).toEqual([
      'Evening',
      'Morning',
    ]);
    expect(vault.wordCount(morning)).toBe(3);
  });

  it('saves encrypted drafts and restores an older revision', async () => {
    const { vault } = await seeded();
    const entry = await vault.createEntry(date, { content: 'original' });
    await vault.saveDraft(date, { content: 'unfinished secret' });
    expect((await vault.listDrafts(date))[0]?.content).toBe('unfinished secret');

    const changed = await vault.updateEntry(entry.id!, { content: 'edited' });
    expect(changed.content).toBe('edited');
    const revisions = await vault.listRevisions(entry.id!);
    expect(revisions).toHaveLength(1);
    expect(revisions[0]?.entry.content).toBe('original');
    await vault.restoreRevision(entry.id!, revisions[0]!.id);
    expect((await vault.listEntries(date))[0]?.content).toBe('original');
  });

  it('moves an entry to encrypted trash, restores it, then deletes it permanently', async () => {
    const { vault } = await seeded();
    const entry = await vault.createEntry(date, { content: 'temporary secret' });
    const trashId = await vault.moveToTrash(entry.id!);
    expect(await vault.listEntries(date)).toHaveLength(0);
    expect((await vault.listTrash())[0]?.entry.content).toBe('temporary secret');
    await vault.restoreFromTrash(trashId);
    expect(await vault.listEntries(date)).toHaveLength(1);
    await vault.permanentlyDeleteTrash(await vault.moveToTrash(entry.id!));
    expect(await vault.listTrash()).toHaveLength(0);
    expect(await vault.listEntries(date)).toHaveLength(0);
  });

  it('round-trips v2 entries through an encrypted backup into a fresh vault', async () => {
    const { vault } = await seeded();
    await vault.writeEntry('2026-02-09', 'legacy secret', 'legacy food');
    await vault.createEntry(date, { title: 'Kept', content: 'v2 secret', tags: ['important'] });
    const backup = parseBackup(await vault.exportBackup(), MAX_BACKUP_BYTES);

    const fresh = await createVault(new MemoryVaultStore(), 'another-strong-password-456');
    expect(await previewBackup(backup, fresh.vault, password)).toEqual({ added: 2, changed: 0, skippedNewer: 0 });
    expect(await importBackup(backup, fresh.vault, password)).toEqual({ added: 2, changed: 0, skippedNewer: 0 });
    expect(await exportReadable(fresh.vault)).toHaveLength(2);
    expect((await fresh.vault.listEntries(date))[0]).toMatchObject({ title: 'Kept', content: 'v2 secret' });
    await expect((await unlockWithPassword(fresh.vault.store, 'another-strong-password-456')).listDates()).resolves.toEqual([
      '2026-02-09',
      date,
    ]);
  });

  it('stores custom templates encrypted and round-trips them through backup', async () => {
    const { store, vault } = await seeded();
    const saved = await vault.saveTemplate({ name: 'Private template', body: 'a personal prompt' });
    expect(saved.id).toBeTruthy();
    expect((await vault.listTemplates())[0]).toMatchObject({ name: 'Private template', body: 'a personal prompt' });
    const raw = store.rawSnapshot();
    const dump = [...raw.records.values()].map((bytes) => new TextDecoder().decode(bytes)).join('');
    expect(dump).not.toContain('Private template');
    expect(dump).not.toContain('a personal prompt');

    const backup = parseBackup(await vault.exportBackup(), MAX_BACKUP_BYTES);
    const fresh = await createVault(new MemoryVaultStore(), 'another-strong-password-456');
    await importBackup(backup, fresh.vault, password);
    expect((await fresh.vault.listTemplates())[0]).toMatchObject({ name: 'Private template' });
    await vault.deleteTemplate(saved.id);
    expect(await vault.listTemplates()).toHaveLength(0);
  });

  it('stores no plaintext metadata in v2 record bytes', async () => {
    const { store, vault } = await seeded();
    await vault.createEntry(date, { title: 'Hidden title', content: 'Hidden body', tags: ['secret-tag'] });
    const raw = store.rawSnapshot();
    const dump = `${raw.header ?? ''}${[...raw.records.values()].map((bytes) => new TextDecoder().decode(bytes)).join('')}`;
    for (const secret of ['Hidden title', 'Hidden body', 'secret-tag']) {
      expect(dump).not.toContain(secret);
    }
  });
});
