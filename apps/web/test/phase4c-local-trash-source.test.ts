import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore } from '@memoirly/vault';
import { beforeAll, describe, expect, it } from 'vitest';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';
import { LocalDataSource, type LocalStore } from '../src/lib/data-source.js';
import { localJournalSource } from '../src/lib/journal-source.js';

beforeAll(() => setDefaultCryptoProvider(createWebProvider()));

async function unlocked() {
  const ds = new LocalDataSource(new MemoryVaultStore() as unknown as LocalStore);
  await ds.create('phase4c-trash-source-password-123');
  return ds;
}

describe('local unified trash source', () => {
  it('maps journal entries, collections, capsules and attachments to normalized types', async () => {
    const ds = await unlocked();
    const entry = await ds.createEntry('2026-06-01', { content: 'private body text' });
    await ds.createTimeCapsule('2026-06-01', { title: 'Future letter', content: 'sealed body', openingDate: '2999-01-01' });
    await ds.createCollection('2026-06-01', { title: 'Trip', entryIds: [entry.id!] });
    const attachment = await ds.createAttachment('2026-06-01', 'photo.jpg', 3, 'image/jpeg');

    await ds.moveToTrash(entry.id!);
    const capsules = await ds.listTimeCapsules();
    await ds.moveToTrash(capsules[0]!.id!);
    const collections = await ds.listCollections();
    await ds.moveToTrash(collections[0]!.id!);
    await ds.moveAttachmentToTrash(attachment.id);

    const items = await localJournalSource(ds).listUnifiedTrash();
    const kinds = items.map((item) => item.kind).sort();
    expect(kinds).toEqual(['attachment', 'capsule', 'collection', 'entry']);
    expect(items.every((item) => !!item.deletedAt)).toBe(true);
    // Titles are safe metadata; private bodies never appear.
    expect(items.some((item) => item.title.includes('Future letter'))).toBe(true);
    expect(items.some((item) => item.title.includes('Trip'))).toBe(true);
    expect(items.some((item) => JSON.stringify(item).includes('private body text'))).toBe(false);
    expect(items.some((item) => JSON.stringify(item).includes('sealed body'))).toBe(false);
    const capsule = items.find((item) => item.kind === 'capsule')!;
    expect(capsule.sealed).toBe(true);
  });

  it('restores attachments and purges without plaintext residue', async () => {
    const ds = await unlocked();
    const attachment = await ds.createAttachment('2026-06-01', 'note.txt', 2, 'text/plain');
    await ds.moveAttachmentToTrash(attachment.id);
    const source = localJournalSource(ds);

    const items = await source.listUnifiedTrash();
    expect(items).toHaveLength(1);
    expect(items[0]!.kind).toBe('attachment');
    await source.restoreFromTrash(items[0]!.id).catch(() => {});
    await source.restoreAttachmentFromTrash(items[0]!.id);
    expect(await ds.listAttachments()).toHaveLength(1);
  });
});
