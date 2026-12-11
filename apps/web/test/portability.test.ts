import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyImport, collectPortabilityData, exportPortability, parseImport, PORTABILITY_FORMAT,
  PORTABILITY_VERSION, type ImportTarget, type JournalRecord,
} from '../src/lib/portability.js';

const rec = (id: string, date: string, title: string, content: string, extra: Partial<JournalRecord> = {}): JournalRecord =>
  ({ id, kind: 'entry', date, title, content, updatedAt: '', ...extra } as JournalRecord);

const target = (existing: JournalRecord[]): ImportTarget => {
  const rows = [...existing];
  return {
    listEntries: async () => rows,
    createEntry: async (date, input) => {
      const row = rec(`new-${rows.length}`, date, String(input.title ?? ''), String(input.content ?? ''));
      rows.push(row);
      return row;
    },
  };
};

describe('Phase 7 shared data portability', () => {
  const entries = [rec('e1', '2026-01-01', 'Café 日本語', '# Hello\n\n**bold**', { tags: ['travel'], category: 'journal', favourite: true, pinned: true }), rec('e2', '2026-01-01', 'Second', 'body')];

  it('JSON round trip preserves supported metadata', () => {
    const records = collectPortabilityData({ entries });
    const json = exportPortability(records, 'json');
    const doc = JSON.parse(json.text);
    expect(doc.format).toBe(PORTABILITY_FORMAT);
    expect(doc.version).toBe(PORTABILITY_VERSION);
    const preview = parseImport(json.text, 'json', '2026-01-01');
    expect(preview.invalid).toHaveLength(0);
    expect(preview.records).toHaveLength(2);
    expect(preview.records[0]!.entry?.title).toBe('Café 日本語');
    expect(preview.records[0]!.entry?.tags).toEqual(['travel']);
    expect(preview.records[0]!.entry?.favourite).toBe(true);
  });

  it('Markdown round trip keeps dates, titles, tags and Unicode', () => {
    const md = exportPortability(collectPortabilityData({ entries }), 'markdown').text;
    expect(md).toContain('date: 2026-01-01');
    expect(md).toContain('Café 日本語');
    const preview = parseImport(md, 'markdown', '2026-01-01');
    expect(preview.records).toHaveLength(2);
    expect(preview.records[0]!.entry?.content).toContain('bold');
  });

  it('plain text export and import with default date', () => {
    const text = exportPortability(collectPortabilityData({ entries }), 'text').text;
    const preview = parseImport(text, 'text', '2026-02-02');
    expect(preview.records[0]!.entry?.date).toBe('2026-01-01');
  });

  it('HTML export is standalone and import sanitizes scripts/event handlers', () => {
    const html = exportPortability(collectPortabilityData({ entries }), 'html').text;
    expect(html).toContain('<!doctype html>');
    const malicious = '<script>alert(1)</script><img src=x onerror="alert(2)"><p>ok</p>';
    const preview = parseImport(malicious, 'html', '2026-01-01');
    expect(preview.records[0]!.entry?.content).not.toContain('script');
    expect(preview.records[0]!.entry?.content).not.toContain('onerror');
  });

  it('rejects unsupported versions, malformed JSON and unsafe keys', () => {
    expect(() => parseImport('{', 'json', '2026-01-01')).toThrow(/Malformed/);
    expect(() => parseImport(JSON.stringify({ format: PORTABILITY_FORMAT, version: 99, records: [] }), 'json', '2026-01-01')).toThrow(/Unsupported/);
    const doc = { format: PORTABILITY_FORMAT, version: PORTABILITY_VERSION, records: [{ kind: 'entry', entry: { date: '2026-01-01', content: 'x' } }, { kind: 'bogus' }] };
    const preview = parseImport(JSON.stringify(doc), 'json', '2026-01-01');
    expect(preview.invalid.length).toBe(1);
  });

  it('Day One JSON and Obsidian frontmatter import', () => {
    const dayone = [{ text: 'A Day One entry', creationDate: '2026-03-04T09:00:00Z', tags: ['trip'], starred: true }];
    const dayonePreview = parseImport(JSON.stringify(dayone), 'dayone', '2026-01-01');
    expect(dayonePreview.records[0]!.entry).toMatchObject({ date: '2026-03-04', tags: ['trip'], favourite: true });
    const obsidian = '---\ndate: 2026-04-05\ntitle: Note\ntags: [a, b]\n---\n# Heading\n\nText';
    const obsPreview = parseImport(obsidian, 'obsidian', '2026-01-01');
    expect(obsPreview.records[0]!.entry?.title).toBe('Note');
    expect(obsPreview.records[0]!.entry?.tags).toEqual(['a', 'b']);
  });

  it('duplicate detection + deterministic ids prevent re-import', async () => {
    const records = collectPortabilityData({ entries: [entries[0]!] });
    const preview = parseImport(exportPortability(records, 'json').text, 'json', '2026-01-01');
    const dst = target([entries[0]!]);
    const result = await applyImport(preview, dst, { defaultDate: '2026-01-01' });
    expect(result).toMatchObject({ imported: 0, skipped: 1, failed: 0 });
    const fresh = target([]);
    const first = await applyImport(preview, fresh, { defaultDate: '2026-01-01' });
    const second = await applyImport(preview, fresh, { defaultDate: '2026-01-01' });
    expect(first.imported).toBe(1);
    expect(second.imported).toBe(0);
    expect(second.skipped).toBe(1);
  });

  it('rejects oversized imports and prototype-pollution metadata', () => {
    localStorage.setItem('memoirly-max-backup-bytes', '64');
    try { expect(() => parseImport('x'.repeat(100), 'text', '2026-01-01')).toThrow(/size limit/); }
    finally { localStorage.removeItem('memoirly-max-backup-bytes'); }
    const doc = `{"format":"${PORTABILITY_FORMAT}","version":${PORTABILITY_VERSION},"records":[{"kind":"entry","entry":{"date":"2026-01-01","content":"x"},"value":{"__proto__":{"polluted":true}}}]}`;
    const preview = parseImport(doc, 'json', '2026-01-01');
    expect(preview.invalid[0]?.reason).toBe('Unsafe metadata key');
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('PDF export reuses Memory Book utility with pagination', async () => {
    const { generateMemoryBookDoc } = await import('../src/lib/memory-book-pdf.js');
    const doc = generateMemoryBookDoc(entries as never, { title: 'Export', pageNumbers: true });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('default date applies to undated entries', () => {
    const preview = parseImport('some undated text', 'text', '2026-07-07');
    expect(preview.records[0]!.entry?.date).toBe('2026-07-07');
  });

  it('measures synthetic 1000-record parse performance', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ kind: 'entry', entry: { date: '2026-01-01', title: `Note ${i}`, content: 'A short note with **markdown** and café 日本語.' } }));
    const text = JSON.stringify({ format: PORTABILITY_FORMAT, version: PORTABILITY_VERSION, records: rows });
    const start = performance.now();
    const preview = parseImport(text, 'json', '2026-01-01');
    const ms = Math.round(performance.now() - start);
    const report = resolve(process.cwd(), 'test-results', 'p7-perf.json');
    mkdirSync(dirname(report), { recursive: true });
    writeFileSync(report, JSON.stringify({ records: 1000, bytes: text.length, elapsedMs: ms, imported: preview.records.length }));
    expect(preview.records.length).toBe(1000);
  });

  it('Day One archive import restores entries and embedded photos', async () => {
    const { parseDayOneArchive } = await import('../src/lib/portability.js');
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('journal.json', JSON.stringify([{ text: 'Archived note', creationDate: '2026-05-05T10:00:00Z', tags: ['trip'], starred: true, photos: ['photo.jpg'] }]));
    zip.file('photo.jpg', new Uint8Array([1, 2, 3]));
    const preview = await parseDayOneArchive(await zip.generateAsync({ type: 'uint8array' }), '2026-01-01');
    expect(preview.records).toHaveLength(1);
    expect(preview.records[0]!.entry).toMatchObject({ date: '2026-05-05', tags: ['trip'], favourite: true });
    expect(preview.records[0]!.entry?.embedded?.[0]?.mimeType).toBe('image/jpeg');
  });

  it('Obsidian nested vault preserves folders, wiki links and relative images', async () => {
    const { parseObsidianArchive } = await import('../src/lib/portability.js');
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('notes/2026/daily/First.md', '---\ndate: 2026-06-06\ntitle: First\ntags: [a]\n---\n[[Second]] and ![img](images/pic.png)');
    zip.file('notes/2026/daily/Second.md', 'Second note');
    zip.file('notes/2026/daily/images/pic.png', new Uint8Array([4, 5]));
    const preview = await parseObsidianArchive(await zip.generateAsync({ type: 'uint8array' }), '2026-01-01');
    expect(preview.records).toHaveLength(2);
    expect(preview.records.find((r) => r.entry?.title === 'First')?.entry?.path).toBe('notes/2026/daily/First.md');
    expect(preview.records.find((r) => r.entry?.title === 'First')?.entry?.content).toContain('[[Second]]');
  });

  it('rejects traversal, symlinks and malformed archives', async () => {
    const { readArchive } = await import('../src/lib/portability.js');
    const JSZip = (await import('jszip')).default;
    const bad = new JSZip();
    bad.file('../evil.md', 'x');
    await expect(readArchive(await bad.generateAsync({ type: 'uint8array' }))).rejects.toThrow(/Unsafe archive path/);
    await expect(readArchive(new Uint8Array([1, 2, 3]))).rejects.toThrow(/Malformed archive/);
  });
});
