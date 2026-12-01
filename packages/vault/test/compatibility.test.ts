import { fromBase64Url, toBase64Url } from '@memoirly/crypto/encoding';
import { describe, expect, it } from 'vitest';
import {
  ENTRY_KIND,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_RECORDS,
  MAX_RECORD_BYTES,
  MemoryVaultStore,
  createVault,
  exportReadable,
  importBackup,
  parseBackup,
  previewBackup,
  verifyBackup,
} from '../src/index.js';

const password = 'compatibility-password-123';
const targetPassword = 'target-password-123';

async function fullVault() {
  const vault = (await createVault(new MemoryVaultStore(), password)).vault;
  await vault.writeEntry('2026-01-01', 'legacy diary body', 'legacy food');
  const entry = await vault.createEntry('2026-01-02', {
    title: 'Rich entry',
    content: '# Heading\n\n**bold** and *italic*',
    tags: ['gratitude'],
    category: 'reflection',
    mood: 'calm',
    favourite: true,
    pinned: true,
    contentFormat: 'markdown-v1',
  });
  await vault.saveDraft('2026-01-03', { title: 'Unfinished', content: 'draft text' });
  await vault.updateEntry(entry.id!, { content: '# Heading\n\n*edited*' });
  await vault.saveTemplate({ name: 'Private template', body: '## Prompt\n\npersonal text' });
  const trashed = await vault.createEntry('2026-01-04', { content: 'trashed body' });
  await vault.moveToTrash(trashed.id!);
  return vault;
}

describe('backup compatibility', () => {
  it('round-trips legacy, v2, draft, revision, trash, template and rich text', async () => {
    const source = await fullVault();
    const backup = parseBackup(await source.exportBackup(), MAX_BACKUP_BYTES);
    const target = (await createVault(new MemoryVaultStore(), targetPassword)).vault;

    // Trash records have no top-level date, so they are carried but not counted.
    expect(await previewBackup(backup, target, password)).toMatchObject({ added: 3, changed: 0, skippedNewer: 0 });
    expect(await importBackup(backup, target, password)).toMatchObject({ added: 3, skippedNewer: 0 });

    expect((await target.readEntry('2026-01-01'))?.content).toBe('legacy diary body');
    const rich = (await target.listEntries('2026-01-02'))[0];
    expect(rich).toMatchObject({
      title: 'Rich entry',
      content: '# Heading\n\n*edited*',
      tags: ['gratitude'],
      category: 'reflection',
      mood: 'calm',
      favourite: true,
      pinned: true,
      contentFormat: 'markdown-v1',
    });
    expect((await target.listDrafts('2026-01-03'))[0]?.content).toBe('draft text');
    expect(await target.listRevisions(rich!.id!)).toHaveLength(1);
    expect((await target.listTemplates())[0]).toMatchObject({ name: 'Private template', body: '## Prompt\n\npersonal text' });
    expect((await target.listTrash())[0]?.entry.content).toBe('trashed body');
    expect(exportReadable(target)).toBeDefined();
    expect((await exportReadable(target)).map((entry) => entry.date)).toContain('2026-01-02');
  });

  it('never overwrites a newer v2 record', async () => {
    const source = await fullVault();
    const original = (await source.listEntries('2026-01-02'))[0]!;
    const backup = parseBackup(await source.exportBackup(), MAX_BACKUP_BYTES);

    const target = (await createVault(new MemoryVaultStore(), targetPassword)).vault;
    const newer = { ...original, content: 'newer saved version', updatedAt: new Date(Date.now() + 120_000).toISOString() };
    const encrypted = await target.encryptRecordForStore(original.id!, ENTRY_KIND, newer);
    await target.store.putRecord(encrypted.id, encrypted.bytes);

    expect(await previewBackup(backup, target, password)).toMatchObject({ skippedNewer: 1 });
    await importBackup(backup, target, password);
    expect((await target.listEntries('2026-01-02'))[0]?.content).toBe('newer saved version');
  });

  it('prunes expired trash with configurable retention', async () => {
    const vault = (await createVault(new MemoryVaultStore(), password)).vault;
    const entry = await vault.createEntry('2026-07-01', { content: 'discardable' });
    await vault.moveToTrash(entry.id!);
    expect(await vault.pruneTrash(365)).toBe(0);
    expect(await vault.listTrash()).toHaveLength(1);
    expect(await vault.pruneTrash(0)).toBe(1);
    expect(await vault.listTrash()).toHaveLength(0);
  });

  it('verifies a backup without importing and honours configurable limits', async () => {
    const source = await fullVault();
    const text = await source.exportBackup();
    const backup = parseBackup(text, text.length, 512 * 1024 * 1024);
    expect(await verifyBackup(backup, password)).toEqual({ ok: true, records: 6 });
    await expect(verifyBackup(backup, 'wrong-password-12345')).rejects.toThrow();
    expect(() => parseBackup(text, MAX_BACKUP_BYTES + 1)).toThrow(/too large/);
    expect(() => parseBackup(text, text.length, 10)).toThrow(/too large/);
    expect(MAX_RECORD_BYTES).toBe(25 * 1024 * 1024);
  });

  it('bounds record count during parsing', async () => {
    const text = await (await fullVault()).exportBackup();
    const parsed = JSON.parse(text) as { records: Record<string, string> };
    for (let i = 0; i < MAX_BACKUP_RECORDS; i += 1) parsed.records[`extra-${i}`] = 'AA';
    const oversized = JSON.stringify(parsed);
    expect(() => parseBackup(oversized, oversized.length)).toThrow(/too many records/);
  });

  it('audits all records and reports corruption', async () => {
    const vault = await fullVault();
    expect(await vault.audit()).toMatchObject({ ok: true });
    const ids = await vault.store.listRecordIds();
    const target = ids[0]!;
    const bytes = (await vault.store.getRecord(target))!;
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    await vault.store.putRecord(target, bytes);
    const result = await vault.audit();
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.id === target)).toBe(true);
    expect(result.checked).toBe(ids.length);
  });

  it('rejects malformed backup records', async () => {
    const source = await fullVault();
    const text = await source.exportBackup();
    const parsed = JSON.parse(text) as { records: Record<string, string> };
    const ids = Object.keys(parsed.records);
    const bytes = fromBase64Url(parsed.records[ids[0]!]!);
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    const tampered = { ...parsed, records: { ...parsed.records, [ids[0]!]: toBase64Url(bytes) } };
    const target = (await createVault(new MemoryVaultStore(), targetPassword)).vault;
    await expect(importBackup(parseBackup(JSON.stringify(tampered), MAX_BACKUP_BYTES), target, password)).rejects.toThrow();
  });
});
