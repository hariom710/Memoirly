import { useState, useEffect } from 'react';
import { Button } from './ui';
import { Card } from './ui';
import type { JournalRecord } from '../lib/journal-source';
import { downloadMemoryBookPdf, type PageFormat } from '../lib/memory-book-pdf';

/** Memory Book PDF generator (Phase 4E M5): selection, page numbering, A4/Letter, page breaks, PDF, print, privacy. */
export function MemoryBook({ entries, collectionEntryIds }: { entries: JournalRecord[]; collectionEntryIds?: string[] }) {
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({ start: '', end: '' });
  const [title, setTitle] = useState<string>('');
  const [subtitle, setSubtitle] = useState<string>('');
  const [coverImage, setCoverImage] = useState<string>('');
  const [format, setFormat] = useState<PageFormat>('a4');
  const [pageNumbers, setPageNumbers] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  useEffect(() => {
    const dates = entries.map((e) => e.date).filter((d): d is string => !!d);
    if (dates.length > 0) { const s = [...dates].sort(); setDateRange({ start: s[0]!, end: s[s.length - 1]! }); }
  }, [entries]);

  const filtered = entries.filter((e) => {
    if (e.kind === 'timecapsule' || e.kind === 'collection') return false;
    if (query && ![e.title, e.content].join(' ').toLowerCase().includes(query.toLowerCase())) return false;
    if (dateRange.start && e.date && e.date < dateRange.start) return false;
    if (dateRange.end && e.date && e.date > dateRange.end) return false;
    return true;
  });

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportPdf = () => {
    const inRange = filtered;
    downloadMemoryBookPdf(inRange, {
      title: title || 'Memory Book', subtitle, coverImageDataUrl: coverImage || undefined,
      format, pageNumbers,
      selectedEntryIds: selected.size > 0 ? [...selected] : undefined,
      collectionEntryIds,
    });
  };

  return (
    <Card className="p-8">
      <h2 className="text-2xl font-bold mb-6">Memory Book PDF</h2>
      <p className="text-xs text-muted mb-4" role="note">
        Readable-export privacy warning: this produces a readable PDF of decrypted content. The file is generated locally and is not encrypted. Keep it private.
      </p>

      <div className="mb-4"><label className="block text-sm font-medium mb-2">Date Range</label>
        <div className="flex items-center gap-2">
          <input type="date" className="rounded-xl border border-black/5 px-3 py-2" value={dateRange.start} onChange={(e) => setDateRange({ start: e.target.value, end: dateRange.end })} />
          <input type="date" className="rounded-xl border border-black/5 px-3 py-2" value={dateRange.end} onChange={(e) => setDateRange({ start: dateRange.start, end: e.target.value })} />
        </div></div>

      <div className="mb-4"><label className="block text-sm font-medium mb-2">Title</label><input className="w-full rounded-xl border border-black/5 px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label className="block text-sm font-medium mt-4 mb-2">Subtitle</label><input className="w-full rounded-xl border border-black/5 px-3 py-2" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></div>

      <div className="mb-4"><label className="block text-sm font-medium mb-2">Cover Image</label><input type="file" accept="image/*" className="w-full rounded-xl border border-black/5 px-3 py-2" onChange={(e) => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = (ev) => setCoverImage(ev.target?.result as string); r.readAsDataURL(f); } }} /></div>

      <div className="mb-4 flex items-center gap-4 text-sm">
        <label>Format <select value={format} onChange={(e) => setFormat(e.target.value as PageFormat)} className="rounded-xl border border-black/5 px-2 py-1"><option value="a4">A4</option><option value="letter">Letter</option></select></label>
        <label><input type="checkbox" checked={pageNumbers} onChange={(e) => setPageNumbers(e.target.checked)} /> Page numbers</label>
      </div>

      <div className="mb-4"><input type="search" placeholder="Search entries" className="w-full rounded-xl border border-black/5 px-3 py-2" value={query} onChange={(e) => setQuery(e.target.value)} /></div>

      <div className="mb-4"><label className="block text-sm font-medium mb-2">Entries ({filtered.length}{selected.size > 0 ? `, ${selected.size} selected` : ''})</label>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((entry) => (
            <Card key={entry.id} className="p-4 h-100">
              <label className="flex items-start gap-2"><input type="checkbox" checked={selected.has(entry.id)} onChange={() => toggle(entry.id)} aria-label={`Select ${entry.title ?? 'entry'}`} />
                <span><h3 className="font-medium truncate">{entry.title || 'Untitled'}</h3><p className="text-sm text-muted line-clamp-2">{entry.content != null ? entry.content.slice(0, 100) : ''}</p><span className="text-xs text-muted">{entry.date ? new Date(entry.date).toLocaleDateString() : ''}</span></span></label>
            </Card>
          ))}
        </div></div>

      <div className="flex gap-2">
        <Button onClick={exportPdf} className="mt-2">Download PDF</Button>
        <Button onClick={() => window.print()} className="mt-2">Print preview / Print</Button>
      </div>
    </Card>
  );
}