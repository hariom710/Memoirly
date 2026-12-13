import { useCallback, useEffect, useMemo, useState } from 'react';
import { TRACKER_KINDS, type JournalSource, type UnifiedTrashItem } from '../lib/journal-source.js';
import { invalidateHistoryFor, recordAction } from '../lib/action-history.js';
import { getSecurityEpoch, useSecurityEpoch } from '../lib/lock-events.js';
import { Button, Card, ConfirmDelete, Input, Label } from './ui.js';

type FilterValue = UnifiedTrashItem['kind'] | 'all' | `tracker:${string}`;

interface TypeOption { value: FilterValue; label: string }

const TYPE_OPTIONS: TypeOption[] = [
  { value: 'all', label: 'All types' },
  { value: 'entry', label: 'Journal & Diary' },
  { value: 'draft', label: 'Drafts' },
  { value: 'attachment', label: 'Attachments' },
  { value: 'collection', label: 'Collections' },
  { value: 'capsule', label: 'Time Capsules' },
  ...TRACKER_KINDS.map((kind) => ({ value: `tracker:${kind}` as FilterValue, label: `${kind[0]!.toUpperCase()}${kind.slice(1)}` })),
];

function retentionDays(): number {
  try {
    const value = Number(localStorage.getItem('memoirly-trash-retention-days'));
    return Number.isFinite(value) && value > 0 ? value : 30;
  } catch { return 30; }
}

function expiryLabel(deletedAt: string, days: number): string {
  const deleted = Date.parse(deletedAt);
  if (!Number.isFinite(deleted)) return 'Retention applies';
  return `Expires ${new Date(deleted + days * 86_400_000).toLocaleDateString()}`;
}

function matchesFilter(item: UnifiedTrashItem, filter: FilterValue): boolean {
  if (filter === 'all') return true;
  if (filter.startsWith('tracker:')) return item.kind === 'tracker' && item.trackerKind === filter.slice(8);
  return item.kind === filter;
}

/** Unified encrypted Recently Deleted view for both server and local modes. */
export function RecentlyDeletedScreen({ source }: { source: JournalSource }) {
  const [items, setItems] = useState<UnifiedTrashItem[]>([]);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<FilterValue>('all');
  const [sort, setSort] = useState<'deleted' | 'name'>('deleted');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmPurge, setConfirmPurge] = useState<UnifiedTrashItem | null>(null);
  const [confirmBulkPurge, setConfirmBulkPurge] = useState(false);
  const [busy, setBusy] = useState(false);
  const epoch = useSecurityEpoch();
  const days = retentionDays();

  const load = useCallback(() => {
    const gen = getSecurityEpoch();
    let active = true;
    setStatus('loading');
    source.listUnifiedTrash()
      .then((rows) => {
        if (!active || gen !== getSecurityEpoch()) return;
        setItems(rows);
        setStatus('ready');
      })
      .catch((error) => {
        if (!active || gen !== getSecurityEpoch()) return;
        setMessage(String(error));
        setStatus('error');
      });
    return () => { active = false; };
  }, [source]);

  useEffect(() => {
    const stop = load();
    return stop;
  }, [load]);

  // No decrypted trash data, selection or pending action survives a security reset.
  useEffect(() => {
    setItems([]); setMessage(''); setQuery(''); setType('all');
    setSort('deleted'); setConfirmPurge(null); setSelected(new Set());
    setConfirmBulkPurge(false); setBusy(false);
  }, [epoch]);

  const restoreKey = (item: UnifiedTrashItem) =>
    item.kind === 'attachment' ? source.restoreAttachmentFromTrash(item.id)
      : item.kind === 'tracker' ? source.restoreTrackerFromTrash(item.id)
      : source.restoreFromTrash(item.id);
  const purgeKey = (item: UnifiedTrashItem) =>
    item.kind === 'attachment' ? source.permanentlyDeleteAttachmentTrash(item.id)
      : item.kind === 'tracker' ? source.permanentlyDeleteTrackerTrash(item.id)
      : source.permanentlyDeleteTrash(item.id);
  const reTrash = (item: UnifiedTrashItem) =>
    item.kind === 'attachment' ? source.moveAttachmentToTrash(item.id)
      : item.kind === 'tracker' ? source.moveTrackerToTrash(item.id, item.trackerKind || '')
      : source.moveToTrash(item.id);

  const recordRestore = (item: UnifiedTrashItem) => recordAction({
    label: 'Deleted record restored',
    targets: [item.id],
    undo: async () => { await reTrash(item); load(); },
    redo: async () => { await restoreKey(item); load(); },
  });

  const restore = async (item: UnifiedTrashItem) => {
    const gen = getSecurityEpoch();
    try {
      await restoreKey(item);
      if (gen !== getSecurityEpoch()) return;
      recordRestore(item);
      setItems((current) => current.filter((row) => row.id !== item.id));
      setSelected((current) => { const next = new Set(current); next.delete(item.id); return next; });
      setMessage('Record restored.');
    } catch (error) {
      if (gen === getSecurityEpoch()) setMessage(String(error));
    }
  };

  const purge = async (item: UnifiedTrashItem) => {
    const gen = getSecurityEpoch();
    try {
      await purgeKey(item);
      if (gen !== getSecurityEpoch()) return;
      invalidateHistoryFor([item.id]);
      setItems((current) => current.filter((row) => row.id !== item.id));
      setSelected((current) => { const next = new Set(current); next.delete(item.id); return next; });
      setConfirmPurge(null);
      setMessage('Permanently deleted. This cannot be undone.');
    } catch (error) {
      if (gen === getSecurityEpoch()) setMessage(String(error));
    }
  };

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (!matchesFilter(item, type)) return false;
      return !needle || item.title.toLowerCase().includes(needle);
    });
    return [...filtered].sort((a, b) => sort === 'name'
      ? a.title.localeCompare(b.title)
      : b.deletedAt.localeCompare(a.deletedAt));
  }, [items, query, type, sort]);

  // Selection never includes hidden or filtered-out records.
  const visibleIds = useMemo(() => new Set(visible.map((item) => item.id)), [visible]);
  const selectedVisible = useMemo(() => visible.filter((item) => selected.has(item.id)), [visible, selected]);

  const toggleSelect = (id: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const selectAllVisible = () => setSelected((current) => {
    const next = new Set(current);
    visibleIds.forEach((id) => next.add(id));
    return next;
  });
  const clearSelection = () => setSelected(new Set());

  const bulkRestore = async () => {
    const gen = getSecurityEpoch();
    if (busy || selectedVisible.length === 0) return;
    setBusy(true);
    let ok = 0;
    const failures: string[] = [];
    for (const item of selectedVisible) {
      try {
        await restoreKey(item);
        if (gen !== getSecurityEpoch()) return;
        recordRestore(item); // only successful reversible operations enter history
        ok += 1;
      } catch (error) {
        failures.push(String(error));
      }
    }
    if (gen !== getSecurityEpoch()) return;
    const done = new Set(selectedVisible.map((item) => item.id));
    setItems((current) => current.filter((row) => !done.has(row.id)));
    setSelected(new Set());
    setBusy(false);
    setMessage(`Restored ${ok} of ${selectedVisible.length} record(s).${failures.length ? ` ${failures.length} failed.` : ''}`);
    load();
  };

  const bulkPurge = async () => {
    const gen = getSecurityEpoch();
    if (busy || selectedVisible.length === 0) return;
    setBusy(true);
    let ok = 0;
    for (const item of selectedVisible) {
      try {
        await purgeKey(item);
        if (gen !== getSecurityEpoch()) return;
        invalidateHistoryFor([item.id]); // permanent deletion never enters history
        ok += 1;
      } catch { /* partial failure is reported below */ }
    }
    if (gen !== getSecurityEpoch()) return;
    const done = new Set(selectedVisible.map((item) => item.id));
    setItems((current) => current.filter((row) => !done.has(row.id)));
    setSelected(new Set());
    setConfirmBulkPurge(false);
    setBusy(false);
    setMessage(`Permanently deleted ${ok} of ${selectedVisible.length} record(s). This cannot be undone.`);
  };

  return (
    <Card className="p-5" data-testid="recently-deleted">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-title">Recently Deleted</h2>
        <span className="text-xs text-muted">Encrypted · retained {days} days</span>
      </div>
      <p className="mb-4 text-sm text-muted">
        Deleted records stay encrypted until the retention window expires. Choose a module in the sidebar to return.
      </p>
      {message && <p role="status" className="mb-3 rounded-xl bg-lavender p-3 text-sm">{message}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        <div>
          <Label htmlFor="trash-search">Search deleted records</Label>
          <Input id="trash-search" aria-label="Search deleted records" placeholder="Search titles…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="trash-type">Record type</Label>
          <select id="trash-type" aria-label="Record type" value={type} onChange={(e) => setType(e.target.value as FilterValue)} className="w-full rounded-xl border border-line bg-surface p-3">
            {TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="trash-sort">Sort by</Label>
          <select id="trash-sort" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="w-full rounded-xl border border-line bg-surface p-3">
            <option value="deleted">Deletion date</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-lavender/40 p-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" aria-label="Select all matching" checked={visible.length > 0 && selectedVisible.length === visible.length}
            onChange={(e) => { if (e.target.checked) selectAllVisible(); else clearSelection(); }} />
          Select all matching
        </label>
        <span data-testid="selection-count" className="text-muted">{selectedVisible.length} selected</span>
        <Button className="px-3 py-1 text-xs" onClick={clearSelection} disabled={selected.size === 0 || busy}>Clear selection</Button>
        <Button className="px-3 py-1 text-xs" onClick={() => void bulkRestore()} disabled={busy || selectedVisible.length === 0}>Restore selected</Button>
        <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={() => setConfirmBulkPurge(true)} disabled={busy || selectedVisible.length === 0}>Delete selected</Button>
      </div>

      {status === 'loading' && <p role="status" className="mt-4 text-sm text-muted">Loading deleted records…</p>}
      {status === 'error' && <p role="alert" className="mt-4 text-sm text-danger">Could not load deleted records. Try again.</p>}
      {status === 'ready' && visible.length === 0 && (
        <p data-testid="trash-empty" className="mt-4 text-sm text-muted">
          {items.length === 0 ? 'Nothing in Recently Deleted.' : 'No records match your filters.'}
        </p>
      )}
      {status === 'ready' && visible.length > 0 && (
        <ul className="mt-4 space-y-2" data-testid="trash-list">
          {visible.map((item) => (
            <li key={item.id} data-testid="trash-row" data-selected={selected.has(item.id) ? 'true' : 'false'}
              className={`rounded-xl border p-3 text-sm ${selected.has(item.id) ? 'border-brand bg-lavender/30' : 'border-line'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input type="checkbox" aria-label={`Select ${item.title}`} checked={selected.has(item.id)} onChange={() => toggleSelect(item.id)} disabled={busy} />
                <strong className="truncate font-medium">{item.title}</strong>
                {item.sealed && <span className="rounded-full bg-lavender px-2 py-0.5 text-xs text-ink" data-testid="capsule-sealed">Sealed</span>}
                <span className="ml-auto text-xs text-muted">{new Date(item.deletedAt).toLocaleString()}</span>
              </div>
              <p className="mt-1 text-xs text-muted">{expiryLabel(item.deletedAt, days)}{item.date ? ` · ${item.date}` : ''}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void restore(item)}>Restore</Button>
                <Button className="bg-lavender text-ink" disabled={busy} onClick={() => setConfirmPurge(item)}>Delete permanently</Button>
              </div>
              {confirmPurge?.id === item.id && (
                <ConfirmDelete
                  message={`Permanently delete “${item.title}”?`}
                  onCancel={() => setConfirmPurge(null)}
                  onConfirm={() => void purge(item)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {confirmBulkPurge && (
        <ConfirmDelete
          message={`Permanently delete ${selectedVisible.length} selected record(s)?`}
          onCancel={() => setConfirmBulkPurge(false)}
          onConfirm={() => void bulkPurge()}
        />
      )}
      {busy && <p role="status" className="mt-3 text-sm text-muted">Working…</p>}
    </Card>
  );
}
