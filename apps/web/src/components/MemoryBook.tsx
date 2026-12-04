import { useState, useEffect } from 'react';
import { Button } from './ui';
import { Card } from './ui';
import type { JournalRecord, JournalSource } from '../lib/journal-source';
import { downloadMemoryBookPdf, type PageFormat } from '../lib/memory-book-pdf';
import { watchLockEvents } from '../lib/lock-events';
import type { CollectionSource } from '../lib/collection-source';
import type { Entry } from '@memoirly/vault';

/** Memory Book PDF generator (Phase 4E M5): selection, page numbering, A4/Letter, page breaks, PDF, print, privacy. */
export function MemoryBook({ entries, collectionEntryIds, source, collectionSource }: { entries: JournalRecord[]; collectionEntryIds?: string[]; source?: JournalSource; collectionSource?: CollectionSource }) {
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({ start: '', end: '' });
  const [title, setTitle] = useState<string>('');
  const [subtitle, setSubtitle] = useState<string>('');
  const [coverImage, setCoverImage] = useState<string>('');
  const [format, setFormat] = useState<PageFormat>('a4');
  const [pageNumbers, setPageNumbers] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [includePhotos, setIncludePhotos] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [message, setMessage] = useState('');
  const [collections, setCollections] = useState<Array<{ id: string; title?: string }>>([]);
  const [collectionMembers, setCollectionMembers] = useState<Record<string, string[]>>({});
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(new Set());

  useEffect(() => {
    const dates = entries.map((e) => e.date).filter((d): d is string => !!d);
    if (dates.length > 0) { const s = [...dates].sort(); setDateRange({ start: s[0]!, end: s[s.length - 1]! }); }
  }, [entries]);

  useEffect(() => watchLockEvents(() => {
    setCancelled(true); setIncludePhotos(false); setMessage('Vault locked — decrypted images cleared.');
    setCollections([]); setCollectionMembers({}); setSelectedCollections(new Set());
  }), []);

  // Real collection + membership retrieval (local or server).
  useEffect(() => {
    if (!collectionSource) return;
    let active = true;
    collectionSource.listCollections().then(async (list: Entry[]) => {
      const members: Record<string, string[]> = {};
      for (const c of list) {
        if (!c.id) continue;
        members[c.id] = (await collectionSource.listCollectionEntries(c.id).catch(() => []))
          .filter((m: Entry) => m.kind === 'entry' || m.kind === 'milestone')
          .map((m: Entry) => m.id ?? '');
      }
      if (active) { setCollections(list.map((c) => ({ id: c.id ?? '', title: c.title }))); setCollectionMembers(members); }
    }).catch((e) => { if (active) setMessage(String(e)); });
    return () => { active = false; };
  }, [collectionSource]);

  const selectedMemberIds = new Set<string>([
    ...(collectionEntryIds ?? []),
    ...[...selectedCollections].flatMap((id) => collectionMembers[id] ?? []),
  ]);

  const filtered = entries.filter((e) => {
    if (e.kind === 'timecapsule' || e.kind === 'collection') return false;
    if (selectedCollections.size > 0 && !selectedMemberIds.has(e.id)) return false;
    if (query && ![e.title, e.content].join(' ').toLowerCase().includes(query.toLowerCase())) return false;
    if (dateRange.start && e.date && e.date < dateRange.start) return false;
    if (dateRange.end && e.date && e.date > dateRange.end) return false;
    return true;
  });

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportPdf = async () => {
    const inRange = filtered;
    const entryImages: Record<string, string[]> = {};
    if (includePhotos && source) {
      // Bounded: one attachment at a time; no object URLs (FileReader data URLs are revoked by GC).
      const attachments = await source.listAttachments().catch(() => []);
      const images = attachments.filter((a) => (a.value.mimeType ?? '').startsWith('image/'));
      for (const entry of inRange) {
        for (const id of (entry.attachments ?? [])) {
          if (cancelled) break;
          const image = images.find((a) => a.id === id);
          if (!image) continue;
          try {
            const bytes = await source.reconstructAttachment(id);
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(new Blob([bytes as BlobPart], { type: image.value.mimeType }));
            });
            (entryImages[entry.id] ??= []).push(dataUrl);
          } catch { /* skip unreadable image */ }
        }
      }
    }
    if (cancelled) return;
    downloadMemoryBookPdf(inRange, {
      title: title || 'Memory Book', subtitle, coverImageDataUrl: coverImage || undefined,
      format, pageNumbers, entryImages,
      selectedEntryIds: selected.size > 0 ? [...selected] : undefined,
      collectionEntryIds: selectedMemberIds.size > 0 ? [...selectedMemberIds] : undefined,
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

      {collections.length > 0 && (
        <div className="mb-4" data-testid="memorybook-collections">
          <label className="block text-sm font-medium mb-2">Collections</label>
          <div className="flex flex-wrap gap-3">
            {collections.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" aria-label={`Collection ${c.title ?? c.id}`} checked={selectedCollections.has(c.id)}
                  onChange={() => setSelectedCollections((prev) => { const n = new Set(prev); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })} />
                {c.title ?? c.id} ({(collectionMembers[c.id] ?? []).length})
              </label>
            ))}
          </div>
        </div>
      )}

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
        <label className="mr-4 text-sm"><input type="checkbox" checked={includePhotos} onChange={(e) => setIncludePhotos(e.target.checked)} aria-label="Include verified entry photos" /> Include verified entry photos</label>
        <Button onClick={() => void exportPdf()} className="mt-2">Download PDF</Button>
        <Button onClick={() => setCancelled(true)} className="mt-2">Cancel</Button>
        <Button onClick={() => { setCancelled(false); setMessage('Ready.'); }} className="mt-2">Reset</Button>
        {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
        <Button onClick={() => window.print()} className="mt-2">Print preview / Print</Button>
      </div>
    </Card>
  );
}