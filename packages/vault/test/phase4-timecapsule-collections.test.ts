import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, ENTRY_KIND, TIMECAPSULE_KIND, COLLECTION_KIND } from '../src/index.js';

async function fresh() {
  const store = new MemoryVaultStore();
  const { vault } = await createVault(store, 'a-strong-test-password-123');
  return vault;
}

describe('Phase 4 Time Capsule + Collections', () => {
  it('unopened capsule is NOT in ordinary listEntries/searchEntries', async () => {
    const vault = await fresh();
    await vault.createEntry('2026-06-01', { title: 'normal', content: 'hello', food: '' });
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 'secret future', content: 'later', openingDate: '2999-01-01' });
    expect(cap.kind).toBe(TIMECAPSULE_KIND);
    const ordinary = await vault.listEntries();
    expect(ordinary.every((e) => e.kind !== TIMECAPSULE_KIND)).toBe(true);
    expect(ordinary.some((e) => e.title === 'secret future')).toBe(false);
    expect((await vault.searchEntries('secret future')).length).toBe(0);
    expect((await vault.listTimeCapsules()).length).toBe(1);
  });

  it('collection is NOT in ordinary listEntries; kind=collection', async () => {
    const vault = await fresh();
    const e1 = await vault.createEntry('2026-06-01', { title: 'mem', content: 'x', food: '' });
    const col = await vault.createCollection('2026-06-01', { title: 'Favorites', entryIds: [e1.id!] });
    expect(col.kind).toBe(COLLECTION_KIND);
    const ordinary = await vault.listEntries();
    expect(ordinary.some((e) => e.kind === COLLECTION_KIND)).toBe(false);
    expect((await vault.listCollections()).length).toBe(1);
    expect((await vault.listCollectionEntries(col.id!)).length).toBe(1);
  });

  it('openTimeCapsule is atomic + duplicate-safe (concurrent calls -> one new entry)', async () => {
    const vault = await fresh();
    const cap = await vault.createTimeCapsule('2026-06-01', { title: 't', content: 'c', openingDate: '2026-06-01' });
    const before = (await vault.listEntries()).length;
    await Promise.all([vault.openTimeCapsule(cap.id!), vault.openTimeCapsule(cap.id!)]);
    const after = (await vault.listEntries()).length;
    // exactly one new ordinary entry created; no duplicate
    expect(after - before).toBe(1);
    // capsule marked opened; no longer in opened-unopened set as future
    expect((await vault.listOpenedTimeCapsules()).length).toBeGreaterThanOrEqual(1);
    // capsule kind preserved
    const caps = await vault.listTimeCapsules();
    expect(caps[0]!.kind).toBe(TIMECAPSULE_KIND);
  });

  it('deleteCollection does NOT delete original memories + recovery', async () => {
    const vault = await fresh();
    const e1 = await vault.createEntry('2026-06-01', { title: 'keep', content: 'x', food: '' });
    const col = await vault.createCollection('2026-06-01', { title: 'C', entryIds: [e1.id!] });
    await vault.deleteCollection(col.id!);
    expect((await vault.listCollections()).length).toBe(0);
    // original memory still present
    expect((await vault.listEntries()).some((e) => e.id === e1.id)).toBe(true);
    // collection in trash; restore
    const trash = await vault.listTrash();
    expect(trash.some((t) => t.entry.id === col.id)).toBe(true);
    const restored = await vault.restoreFromTrash(trash.find((t) => t.entry.id === col.id)!.id);
    expect(restored.kind).toBe(COLLECTION_KIND);
    expect((await vault.listCollections()).length).toBe(1);
    expect((await vault.listEntries()).some((e) => e.id === e1.id)).toBe(true);
  });

  it('addEntryToCollection dedups; removeEntryFromCollection removes; originals intact', async () => {
    const vault = await fresh();
    const e1 = await vault.createEntry('2026-06-01', { title: 'm', content: 'x', food: '' });
    const col = await vault.createCollection('2026-06-01', { title: 'C' });
    await vault.addEntryToCollection(col.id!, e1.id!);
    await vault.addEntryToCollection(col.id!, e1.id!);
    expect((await vault.listCollectionEntries(col.id!)).length).toBe(1);
    await vault.removeEntryFromCollection(col.id!, e1.id!);
    expect((await vault.listCollectionEntries(col.id!)).length).toBe(0);
    expect((await vault.listEntries()).some((e) => e.id === e1.id)).toBe(true);
  });

  it('kind=entry for ordinary entries unaffected', async () => {
    const vault = await fresh();
    const e = await vault.createEntry('2026-06-01', { title: 'n', content: 'x', food: '' });
    expect(e.kind).toBe(ENTRY_KIND);
  });
});