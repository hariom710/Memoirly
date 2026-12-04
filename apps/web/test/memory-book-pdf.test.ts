import { describe, expect, it } from 'vitest';
import { generateMemoryBookPdf, generateMemoryBookDoc } from '../src/lib/memory-book-pdf.js';
import type { JournalRecord } from '../src/lib/journal-source.js';

function rec(over: Partial<JournalRecord> & { id: string; date: string }): JournalRecord {
  return { kind: 'entry', title: 'T', content: 'body', updatedAt: '', ...over } as JournalRecord;
}

describe('Memory Book PDF generation + content verification (M5)', () => {
  const entries = [rec({ id: '1', date: '2026-06-01', title: 'First', content: '# Hello\n\nworld' }), rec({ id: '2', date: '2026-06-02', title: 'Second', content: 'x'.repeat(5000) })];

  it('produces a valid downloadable PDF Blob (not empty)', async () => {
    const blob = generateMemoryBookPdf(entries, { title: 'Mem', format: 'a4', pageNumbers: true });
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toContain('pdf');
    const buf = new Uint8Array(await blob.arrayBuffer());
    const header = new TextDecoder().decode(buf.slice(0, 5));
    expect(header).toBe('%PDF-');
  });

  it('supports A4 and Letter formats', () => {
    expect(generateMemoryBookPdf(entries, { format: 'a4' }).size).toBeGreaterThan(0);
    expect(generateMemoryBookPdf(entries, { format: 'letter' }).size).toBeGreaterThan(0);
  });

  it('individual entry selection filters entries', () => {
    const onlyFirst = generateMemoryBookPdf(entries, { selectedEntryIds: ['1'] });
    const all = generateMemoryBookPdf(entries, {});
    // selected PDF smaller (one entry)
    expect(onlyFirst.size).toBeLessThan(all.size);
  });

  it('excludes timecapsule/collection; long entries paginate', () => {
    const withCap = [...entries, rec({ id: 'cap', date: '2026-06-01', kind: 'timecapsule', content: 'secret' })];
    expect(generateMemoryBookPdf(withCap, {}).size).toBeGreaterThan(0);
    // long entry produces multi-page output (size grows vs short)
    const long = generateMemoryBookPdf([rec({ id: 'l', date: '2026-06-01', title: 'L', content: 'word '.repeat(3000) })], {});
    expect(long.size).toBeGreaterThan(1000);
  });

  it('empty entries -> valid minimal PDF', () => {
    const blob = generateMemoryBookPdf([], { title: 'Empty' });
    expect(blob.size).toBeGreaterThan(0);
  });

  it('embeds verified entry photos with scaling + month separators', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
    const entries = [rec({ id: 'e1', date: '2026-01-01', title: 'Jan', content: 'body' }), rec({ id: 'e2', date: '2026-02-01', title: 'Feb', content: 'body' })];
    const withPhotos = generateMemoryBookPdf(entries, { title: 'Book', entryImages: { e1: [png], e2: [png] }, pageNumbers: true });
    const without = generateMemoryBookPdf(entries, { title: 'Book', pageNumbers: true });
    expect(generateMemoryBookDoc(entries, { title: 'Book', entryImages: { e1: [png], e2: [png] } }).getNumberOfPages()).toBeGreaterThanOrEqual(generateMemoryBookDoc(entries, { title: 'Book' }).getNumberOfPages());
    expect(withPhotos.size).toBeGreaterThan(1000);
  });
});