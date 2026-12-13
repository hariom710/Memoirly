import { useEffect, useMemo, useState, type Ref } from 'react';
import { parseISO } from 'date-fns';
import { CalendarDays, Clock3, Copy, Grid3X3, Link2, List, Paperclip, Pin, Sparkles, Star, Trash2 } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import type { JournalFilters, JournalRecord } from '../lib/journal-source.js';
import { loadAppearance } from '../lib/appearance.js';
import { loadBrowsePrefs, saveBrowsePrefs, type BrowseView } from '../lib/browse-prefs.js';
import { useSecurityEpoch } from '../lib/lock-events.js';
import { attachmentCategory, downloadAttachment, formatBytes } from '../lib/attachments.js';
import { Button, Card, Input, Label } from './ui.js';
import { AttachmentGallery, type AttachmentItem } from './AttachmentPreview.js';
import { EntryActionsMenu, type EntryAction } from './EntryActionsMenu.js';

const PAGE_SIZE = 24;
const VIEWS: Array<{ id: BrowseView; label: string; icon: typeof List }> = [
  { id: 'list', label: 'List', icon: List },
  { id: 'grid', label: 'Grid', icon: Grid3X3 },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'timeline', label: 'Timeline', icon: Clock3 },
];

export interface BrowseHandlers {
  onOpen(entry: JournalRecord): void;
  onTrash(entry: JournalRecord): void;
  onFavourite(entry: JournalRecord, next: boolean): void;
  onPin(entry: JournalRecord, next: boolean): void;
  onDuplicate(entry: JournalRecord): void;
  onHistory?(entry: JournalRecord): void;
  onSummarize?(entry: JournalRecord): void;
  onRelated?(entry: JournalRecord): void;
  onRemoveAttachment?(item: AttachmentItem, ownerId: string): void;
  onOpenAttachment?(items: AttachmentItem[], index: number): void;
}

/**
 * Shared entry browser with list, grid, calendar and timeline views, in-memory
 * filters, incremental loading and security-reset cleanup. All decrypted data is
 * passed in by the caller and held only in memory for the current session.
 */
export function JournalBrowser({
  source,
  entries,
  attachments = {},
  loading = false,
  filters,
  onFiltersChange,
  onSearch,
  onClearFilters,
  handlers,
  hasAttachments = false,
  onHasAttachmentsChange,
  searchRef,
  related,
  relatedForId,
  onDismissRelated,
}: {
  source: import('../lib/journal-source.js').JournalSource;
  entries: JournalRecord[];
  attachments?: Record<string, AttachmentItem[]>;
  loading?: boolean;
  filters: JournalFilters;
  onFiltersChange: (filters: JournalFilters) => void;
  onSearch: () => void;
  onClearFilters: () => void;
  handlers: BrowseHandlers;
  hasAttachments?: boolean;
  onHasAttachmentsChange?: (value: boolean) => void;
  searchRef?: Ref<HTMLInputElement>;
  related?: Array<{ label: string; id: string; score: number }>;
  relatedForId?: string | null;
  onDismissRelated?: () => void;
}) {
  const [view, setView] = useState<BrowseView>(() => loadBrowsePrefs().view);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [month, setMonth] = useState(() => parseISO(new Date().toISOString().slice(0, 10)));
  const epoch = useSecurityEpoch();

  // A lock, logout or vault switch invalidates any transient browsing state.
  useEffect(() => { setVisibleCount(PAGE_SIZE); setMonth(parseISO(new Date().toISOString().slice(0, 10))); }, [epoch]);

  useEffect(() => {
    saveBrowsePrefs({ view });
    setVisibleCount(PAGE_SIZE);
  }, [view]);

  // Attachment-only filtering is applied in memory on the already-decrypted list.
  const filtered = useMemo(
    () => (hasAttachments ? entries.filter((entry) => (attachments[entry.id] ?? []).length > 0) : entries),
    [entries, attachments, hasAttachments],
  );
  const shown = filtered.slice(0, visibleCount);
  const writtenDays = useMemo(
    () => filtered.map((entry) => entry.date && parseISO(entry.date)).filter((date): date is Date => !!date && !Number.isNaN(date.getTime())),
    [filtered],
  );
  const entryForDate = (date: Date) => filtered.find((entry) => entry.date === date.toISOString().slice(0, 10));

  const grouped = useMemo(() => {
    const map = new Map<string, Map<string, JournalRecord[]>>();
    for (const entry of [...filtered].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))) {
      const year = (entry.date ?? '').slice(0, 4) || 'Undated';
      const monthKey = (entry.date ?? '').slice(0, 7) || 'Undated';
      if (!map.has(year)) map.set(year, new Map());
      const months = map.get(year)!;
      if (!months.has(monthKey)) months.set(monthKey, []);
      months.get(monthKey)!.push(entry);
    }
    return map;
  }, [filtered]);

  const set = (patch: Partial<JournalFilters>) => onFiltersChange({ ...filters, ...patch });

  const card = (entry: JournalRecord) => {
    const items = attachments[entry.id] ?? [];
    const image = items.find((item) => attachmentCategory(item.value.mimeType) === 'image' && item.value.thumbnailBase64);
    const entryActions: EntryAction[] = [
      { label: 'Duplicate entry', icon: <Copy size={14} />, onSelect: () => handlers.onDuplicate(entry) },
      { label: entry.favourite ? 'Remove favourite' : 'Add favourite', icon: <Star size={14} fill={entry.favourite ? 'currentColor' : 'none'} />, onSelect: () => handlers.onFavourite(entry, !entry.favourite) },
      { label: entry.pinned ? 'Unpin entry' : 'Pin entry', icon: <Pin size={14} />, onSelect: () => handlers.onPin(entry, !entry.pinned) },
      ...(handlers.onHistory ? [{ label: 'Revision history', icon: <Clock3 size={14} />, onSelect: () => handlers.onHistory!(entry) }] : []),
      ...(handlers.onSummarize ? [{ label: 'Summarize', icon: <Sparkles size={14} />, onSelect: () => handlers.onSummarize!(entry) }] : []),
      ...(handlers.onRelated ? [{ label: 'Related memories', icon: <Link2 size={14} />, onSelect: () => handlers.onRelated!(entry) }] : []),
      { label: 'Move to trash', icon: <Trash2 size={14} />, destructive: true, onSelect: () => handlers.onTrash(entry) },
    ];
    const actions = (
      <div className="mt-4 flex items-center gap-2 border-t border-line/60 pt-3">
        <Button onClick={() => handlers.onOpen(entry)} className="min-h-11">Edit</Button>
        <EntryActionsMenu label={`Actions for ${entry.title || 'Untitled'}`} actions={entryActions} />
      </div>
    );
    const gallery = items.some((item) => attachmentCategory(item.value.mimeType) === 'image') && handlers.onOpenAttachment && (
      <AttachmentGallery
        items={items}
        onOpen={(index) => handlers.onOpenAttachment!(items, index)}
        onRemove={(item) => { if (handlers.onRemoveAttachment) handlers.onRemoveAttachment(item, entry.id); }}
      />
    );
    const attachmentRow = items.length > 0 && (
      <div className="mt-2 flex flex-wrap gap-2" data-testid="entry-attachment-chips">
        {items.filter((item) => attachmentCategory(item.value.mimeType) !== 'image').map((item) => {
          const category = attachmentCategory(item.value.mimeType);
          return (
            <span key={item.id} className="inline-flex items-center gap-1 rounded-lg bg-lavender/50 px-2 py-1 text-xs">
              <Paperclip size={11} />
              <button type="button" className="hover:underline" onClick={() => {
                if (handlers.onOpenAttachment) handlers.onOpenAttachment(items, items.indexOf(item));
                else if (category === 'document') void downloadAttachment(source, item.id, item.value.name, item.value.mimeType);
              }}>{item.value.name}</button>
              <span className="text-muted">{formatBytes(item.value.sizeBytes)}</span>
              {category === 'document' && (
                <button type="button" className="text-brand hover:underline" onClick={() => void downloadAttachment(source, item.id, item.value.name, item.value.mimeType)}>Download</button>
              )}
              {handlers.onRemoveAttachment && (
                <button type="button" aria-label="Remove attachment" className="text-danger hover:underline" onClick={() => handlers.onRemoveAttachment!(item, entry.id)}>×</button>
              )}
            </span>
          );
        })}
      </div>
    );
    const meta = (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <strong className="min-w-0 truncate text-[15px] font-semibold text-ink text-pretty">{entry.title || 'Untitled'}</strong>
        <time className="shrink-0 text-xs tabular-nums text-muted" dateTime={entry.date}>{entry.date || 'Undated'}</time>
        {entry.mood && <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted"><span className="m-mood-dot" data-mood={entry.mood} aria-hidden="true" /> {entry.mood}</span>}
        {entry.favourite && <span aria-label="Favourite" className="text-brand" title="Favourite">★</span>}
        {entry.pinned && <span aria-label="Pinned" className="text-brand" title="Pinned">↑</span>}
        {items.length > 0 && <span aria-label={`${items.length} attachments`} className="text-xs text-muted"><Paperclip size={11} className="inline" aria-hidden="true" /> {items.length}</span>}
      </div>
    );
    const tags = (entry.tags?.length ?? 0) > 0 && <p className="mt-2 flex flex-wrap gap-1 text-xs text-muted" data-testid="entry-tags">{entry.tags!.map((tag) => <span key={tag} className="rounded-lg bg-lavender/40 px-2 py-0.5">{tag}</span>)}</p>;
    const preview = <p className="mt-2 line-clamp-3 break-words text-sm leading-relaxed text-ink/80">{entry.content != null ? entry.content.slice(0, 200) : ''}</p>;
    const relatedPanel = related && relatedForId === entry.id && related.length > 0 && (
      <div className="mt-3 rounded-xl border border-black/5 bg-lavender/40 p-3 text-sm" data-testid="related-memories">
        <div className="flex items-center gap-2"><strong>Related memories</strong><Button className="px-2 py-1 text-xs" onClick={onDismissRelated}>Dismiss</Button></div>
        <ul className="mt-1 space-y-1">
          {related.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{item.label}</span>
              <Button className="px-2 py-1 text-xs" onClick={() => { const found = entries.find((candidate) => candidate.id === item.id); if (found) handlers.onOpen(found); }}>Open</Button>
            </li>
          ))}
        </ul>
      </div>
    );
    return { meta, tags, preview, attachmentRow, actions, image, gallery, relatedPanel };
  };

  return (
    <Card className="p-5" data-testid="journal-browser">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-title">Entries</h2>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="View" data-testid="view-switcher">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              className={`m-press min-h-11 rounded-xl px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${view === id ? 'bg-brand text-on-accent shadow-sm' : 'bg-surface2 text-ink hover:bg-lavender/70'}`}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              <Icon size={14} /> {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4" data-testid="browse-filters">
        <Input ref={searchRef} aria-label="Search entries" placeholder="Search decrypted entries…" value={filters.query ?? ''} onChange={(event) => set({ query: event.target.value })} />
        <Input aria-label="Tag filter" placeholder="Tag" value={filters.tag ?? ''} onChange={(event) => set({ tag: event.target.value })} />
        <Input aria-label="Category filter" placeholder="Category" value={filters.category ?? ''} onChange={(event) => set({ category: event.target.value })} />
        <Input aria-label="Mood filter" placeholder="Mood" value={filters.mood ?? ''} onChange={(event) => set({ mood: event.target.value })} />
        <div><Label htmlFor="browse-from">From</Label><input id="browse-from" type="date" value={filters.from ?? ''} onChange={(event) => set({ from: event.target.value })} className="w-full rounded-xl border p-2" /></div>
        <div><Label htmlFor="browse-to">To</Label><input id="browse-to" type="date" value={filters.to ?? ''} onChange={(event) => set({ to: event.target.value })} className="w-full rounded-xl border p-2" /></div>
        <div>
          <Label htmlFor="browse-sort">Sort by</Label>
          <select
            id="browse-sort"
            value={filters.sortBy === 'created' && filters.sortDir === 'asc' ? 'createdOldest' : (filters.sortBy ?? 'updated')}
            onChange={(event) => {
              const option = event.target.value;
              if (option === 'createdOldest') set({ sortBy: 'created', sortDir: 'asc' });
              else if (option === 'title') set({ sortBy: 'title', sortDir: 'asc' });
              else set({ sortBy: option as JournalFilters['sortBy'], sortDir: 'desc' });
            }}
            className="w-full rounded-xl border p-2"
          >
            <option value="created">Newest</option>
            <option value="createdOldest">Oldest</option>
            <option value="updated">Recently modified</option>
            <option value="title">Title</option>
          </select>
        </div>
        <div className="flex flex-col justify-end gap-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filters.favouritesOnly} onChange={(event) => set({ favouritesOnly: event.target.checked })} /> Favourites only</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filters.pinnedOnly} onChange={(event) => set({ pinnedOnly: event.target.checked })} /> Pinned only</label>
        </div>
      </div>
      {onHasAttachmentsChange && (
        <label className="mt-3 flex items-center gap-2 text-sm" data-testid="attachments-filter">
          <input type="checkbox" checked={hasAttachments} onChange={(event) => onHasAttachmentsChange(event.target.checked)} /> With attachments only
        </label>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={onSearch}>Search</Button>
        <Button className="bg-lavender text-ink" onClick={onClearFilters}>Clear all filters</Button>
      </div>

      <p className="mt-4 text-sm text-muted" data-testid="result-count">
        <span aria-live="polite">{loading ? 'Loading entries…' : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`}</span>
      </p>

      {!loading && filtered.length === 0 && (
        <div className="mt-3 rounded-2xl border border-dashed p-6 text-center" data-testid="browse-empty">
          <p className="text-sm text-muted">No entries match these filters.</p>
          <Button className="mt-3 bg-lavender text-ink" onClick={onClearFilters}>Clear filters</Button>
        </div>
      )}

      {view === 'list' && (
        <div className="mt-3 space-y-3" data-testid="browse-list">
          {shown.map((entry) => {
            const parts = card(entry);
            return (
              <div key={entry.id} className="m-entry-card rounded-2xl border border-line/70 bg-surface/70 p-4 transition-shadow hover:shadow-md" data-testid="browse-entry-card">
                {parts.meta}{parts.preview}{parts.tags}{parts.gallery}{parts.attachmentRow}{parts.actions}{parts.relatedPanel}
              </div>
            );
          })}
        </div>
      )}

      {view === 'grid' && (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="browse-grid">
          {shown.map((entry) => {
            const parts = card(entry);
            return (
              <div key={entry.id} className="m-entry-card m-card flex min-w-0 flex-col overflow-hidden p-4" data-testid="browse-memory-card">
                {parts.image && <img src={parts.image.value.thumbnailBase64} alt="" className="mb-3 h-32 w-full rounded-xl object-cover" />}
                {parts.meta}{parts.tags}
                <p className="mt-1 line-clamp-3 text-sm">{entry.content ?? ''}</p>
                {parts.gallery}
                {parts.attachmentRow}
                {parts.actions}
                {parts.relatedPanel}
              </div>
            );
          })}
        </div>
      )}

      {view === 'calendar' && (
        <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,380px)_1fr]" data-testid="browse-calendar">
          <DayPicker
            weekStartsOn={loadAppearance().weekStart}
            mode="single"
            month={month}
            onMonthChange={setMonth}
            onSelect={(date) => { if (!date) return; const found = entryForDate(date); if (found) handlers.onOpen(found); }}
            modifiers={{ written: writtenDays }}
            modifiersClassNames={{ written: 'bg-lavender text-ink font-semibold ring-1 ring-brand/60' }}
            classNames={{
              months: 'flex', month: 'w-full', caption: 'hidden',
              weekdays: 'grid grid-cols-7 text-xs text-muted', weekday: 'py-2 text-center',
              month_grid: 'grid grid-cols-7 gap-1', day: 'h-10 rounded-xl text-center hover:bg-brand/10',
              selected: 'bg-brand text-on-accent', today: 'ring-2 ring-brand/40', outside: 'opacity-30',
            }}
          />
          <ul className="space-y-2" data-testid="browse-calendar-list">
            {shown.map((entry) => {
              const parts = card(entry);
              return <li key={entry.id} className="rounded-xl border border-black/5 p-3">{parts.meta}{parts.tags}{parts.actions}</li>;
            })}
          </ul>
        </div>
      )}

      {view === 'timeline' && (
        <div className="mt-4 space-y-6" data-testid="browse-timeline">
          {[...grouped.entries()].map(([year, months]) => (
            <section key={year}>
              <h3 className="m-title mb-3 text-brand">{year}</h3>
              {[...months.entries()].map(([monthKey, monthEntries]) => (
                <div key={monthKey} className="mb-4 pl-4 border-l-2 border-lavender">
                  <h4 className="mb-2 text-sm font-semibold text-muted">{monthKey}</h4>
                  <div className="space-y-2">
                    {monthEntries.map((entry) => {
                      const parts = card(entry);
                      return <div key={entry.id} className="rounded-xl bg-surface/60 p-3" data-testid="timeline-entry">{parts.meta}{parts.preview}{parts.tags}{parts.actions}</div>;
                    })}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}

      {filtered.length > visibleCount && (
        <div className="mt-4 text-center">
          <Button className="bg-lavender text-ink" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)} data-testid="load-more">
            Load more ({filtered.length - visibleCount} remaining)
          </Button>
        </div>
      )}
    </Card>
  );
}
