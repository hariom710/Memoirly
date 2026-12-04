import { jsPDF } from 'jspdf';
import type { JournalRecord } from './journal-source';

export type PageFormat = 'a4' | 'letter';

export interface MemoryBookOptions {
  title?: string;
  subtitle?: string;
  coverImageDataUrl?: string;
  format?: PageFormat;
  /** individual entry selection; if empty, all entries */
  selectedEntryIds?: string[];
  /** collection membership filter */
  collectionEntryIds?: string[];
  pageNumbers?: boolean;
  /** entryId -> data URLs of verified image attachments */
  entryImages?: Record<string, string[]>;
}

const MARGIN = 56;
const PAGE_FORMATS: Record<PageFormat, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** Generate a downloadable PDF entirely offline; returns Blob. */
export function generateMemoryBookDoc(entries: JournalRecord[], opts: MemoryBookOptions = {}): jsPDF {
  return buildMemoryBook(entries, opts);
}

export function generateMemoryBookPdf(entries: JournalRecord[], opts: MemoryBookOptions = {}): Blob {
  return buildMemoryBook(entries, opts).output('blob');
}

function buildMemoryBook(entries: JournalRecord[], opts: MemoryBookOptions = {}): jsPDF {
  const format = opts.format ?? 'a4';
  const [pw, ph] = PAGE_FORMATS[format];
  const doc = new jsPDF({ unit: 'pt', format });
  const selected = filterEntries(entries, opts);
  const usableW = pw - MARGIN * 2;

  // Cover page
  if (opts.title || opts.subtitle || opts.coverImageDataUrl) {
    doc.setFontSize(28);
    doc.text(opts.title ?? 'Memory Book', pw / 2, ph / 2 - 20, { align: 'center' });
    if (opts.subtitle) { doc.setFontSize(14); doc.text(opts.subtitle, pw / 2, ph / 2 + 10, { align: 'center' }); }
    if (opts.coverImageDataUrl) {
      try { addScaledImage(doc, opts.coverImageDataUrl, MARGIN, ph / 2 + 30, usableW, ph / 4); } catch { /* skip unreadable image */ }
    }
    doc.addPage();
  }

  let y = MARGIN;
  const pageNumbers = opts.pageNumbers ?? true;

  const newPageIfNeeded = (need: number) => {
    if (y + need > ph - MARGIN - 20) { doc.addPage(); y = MARGIN; }
  };

  let lastMonth = '';
  selected.forEach((entry, idx) => {
    // month / chapter separator
    const month = (entry.date ?? '').slice(0, 7);
    if (month !== lastMonth) {
      if (idx > 0 || lastMonth) { doc.addPage(); y = MARGIN; }
      doc.setFontSize(13);
      doc.text(month || 'Undated', MARGIN, y);
      y += 26;
      lastMonth = month;
    }
    // explicit page break before each entry (except first)
    if (idx > 0) { doc.addPage(); y = MARGIN; }
    doc.setFontSize(16);
    const heading = entry.title ?? 'Untitled';
    const headLines = doc.splitTextToSize(heading, usableW) as string[];
    headLines.forEach((line) => { newPageIfNeeded(20); doc.text(line, MARGIN, y); y += 20; });
    doc.setFontSize(9);
    const dateStr = entry.date ? new Date(entry.date).toLocaleDateString() : '';
    if (dateStr) { doc.setTextColor(120); doc.text(dateStr, MARGIN, y); y += 14; doc.setTextColor(0); }
    // tags
    if (entry.tags?.length) { doc.text(entry.tags.join(' · '), MARGIN, y); y += 12; }
    y += 6;
    doc.setFontSize(11);
    const body = stripMarkdown(entry.content ?? '');
    const lines = doc.splitTextToSize(body, usableW) as string[];
    // long-entry pagination: add page breaks as needed
    lines.forEach((line) => {
      newPageIfNeeded(14);
      doc.text(line, MARGIN, y);
      y += 14;
    });
    // optional verified entry photos (scaled, aspect preserved)
    for (const dataUrl of (opts.entryImages?.[entry.id] ?? [])) {
      newPageIfNeeded(ph / 3);
      try { addScaledImage(doc, dataUrl, MARGIN, y, usableW, ph / 3); y += ph / 3 + 8; } catch { /* skip unreadable image */ }
    }
    y += 10;
  });

  // page numbering footer on every page
  if (pageNumbers) {
    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
      doc.setPage(p);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`${p} / ${total}`, pw - MARGIN, ph - 24, { align: 'right' });
      doc.text('Memoirly · readable export · keep private', MARGIN, ph - 24);
    }
  }

  return doc;
}

function filterEntries(entries: JournalRecord[], opts: MemoryBookOptions): JournalRecord[] {
  let list = entries.filter((e) => e.kind !== 'timecapsule' && e.kind !== 'collection');
  if (opts.selectedEntryIds && opts.selectedEntryIds.length > 0) {
    const sel = new Set(opts.selectedEntryIds);
    list = list.filter((e) => sel.has(e.id));
  }
  if (opts.collectionEntryIds && opts.collectionEntryIds.length > 0) {
    const col = new Set(opts.collectionEntryIds);
    list = list.filter((e) => col.has(e.id));
  }
  // chronological
  return [...list].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
}

function stripMarkdown(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>]/g, '')
    .trim();
}

/** Scale image to fit maxW x maxH preserving aspect ratio. */
function addScaledImage(doc: jsPDF, dataUrl: string, x: number, y: number, maxW: number, maxH: number): void {
  const props = doc.getImageProperties(dataUrl);
  const ratio = Math.min(maxW / props.width, maxH / props.height, 1);
  const w = props.width * ratio;
  const h = props.height * ratio;
  doc.addImage(dataUrl, props.fileType ?? 'PNG', x + (maxW - w) / 2, y, w, h);
}

/** Trigger download. */
export function downloadMemoryBookPdf(entries: JournalRecord[], opts: MemoryBookOptions = {}, filename = 'memory-book.pdf'): void {
  const blob = generateMemoryBookPdf(entries, opts);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}