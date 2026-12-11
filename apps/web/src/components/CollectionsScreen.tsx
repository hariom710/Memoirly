import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Entry } from '@memoirly/vault';
import type { CollectionSource } from '../lib/collection-source.js';
import { todayKey } from '../lib/date.js';
import { watchLockEvents } from '../lib/lock-events.js';
import { Button, Card, ConfirmDelete, ErrorText, Input, Label } from './ui.js';

/** Shared local/server Collections screen. Collections reference records; they never copy them. */
export function CollectionsScreen({ source }: { source: CollectionSource }) {
  const [collections, setCollections] = useState<Entry[]>([]);
  const [trash, setTrash] = useState<Array<{ id: string; entry: Entry }>>([]);
  const [members, setMembers] = useState<Record<string, Entry[]>>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cover, setCover] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [memberId, setMemberId] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'title' | 'date'>('title');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);

  const load = useCallback(() => {
    setStatus('loading');
    Promise.all([source.listCollections(), source.listTrash()])
      .then(async (list) => {
        setCollections(list[0]);
        setTrash(list[1].filter((r) => r.entry?.kind === 'collection'));
        const next: Record<string, Entry[]> = {};
        for (const c of list[0]) {
          if (!c.id) continue;
          next[c.id] = await source.listCollectionEntries(c.id).catch(() => []);
        }
        setMembers(next);
        setStatus('ready');
      })
      .catch((error) => { setMessage(String(error)); setStatus('error'); });
  }, [source]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => watchLockEvents(() => {
    setCollections([]); setTrash([]); setMembers({}); setTitle(''); setDescription('');
    setCover(''); setEditing(null); setMemberId(''); setStatus('loading'); setMessage('Vault locked.');
  }), []);

  const save = async () => {
    try {
      setMessage('Saving…');
      if (!title.trim()) throw new Error('Please enter a name');
      if (editing) await source.updateCollection(editing, { title, description, coverAttachmentId: cover || undefined });
      else await source.createCollection(todayKey(), { title, description, coverAttachmentId: cover || undefined });
      setMessage('Collection saved.');
      setTitle(''); setDescription(''); setCover(''); setEditing(null); load();
    } catch (error) { setMessage(String(error)); }
  };

  const addMember = async (_id: string) => {
    if (!editing || !memberId.trim()) return;
    try { await source.addEntryToCollection(editing, memberId.trim()); setMemberId(''); setMessage('Member added.'); load(); }
    catch (error) { setMessage(String(error)); }
  };

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = collections.filter((c) => !needle || (c.title ?? '').toLowerCase().includes(needle));
    return [...list].sort((a, b) => sort === 'title' ? (a.title ?? '').localeCompare(b.title ?? '') : (a.date ?? '').localeCompare(b.date ?? ''));
  }, [collections, search, sort]);

  return (
    <div className="space-y-4" data-testid="collections-screen">
      <Card className="p-5">
        <h2 className="m-title mb-3">{editing ? 'Edit collection' : 'Create a collection'}</h2>
        {message && <p role="status" className="mb-3 rounded-xl bg-lavender p-3 text-sm">{message}</p>}
        {status === 'loading' && <p role="status" className="text-sm text-muted">Loading…</p>}
        {status === 'error' && <ErrorText>Could not load collections.</ErrorText>}
        <div className="grid gap-3 md:grid-cols-2">
          <div><Label htmlFor="collection-title">Name</Label><Input id="collection-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><Label htmlFor="collection-cover">Cover attachment id</Label><Input id="collection-cover" value={cover} onChange={(e) => setCover(e.target.value)} /></div>
        </div>
        <div className="mt-3"><Label htmlFor="collection-description">Description</Label><textarea id="collection-description" className="w-full rounded-xl border p-2" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => void save()}>{editing ? 'Update collection' : 'Create collection'}</Button>
          {editing && <Button onClick={() => { setEditing(null); setTitle(''); setDescription(''); setCover(''); }}>Cancel edit</Button>}
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap gap-2">
          <Input aria-label="Search collections" placeholder="Search collections" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button onClick={() => setSort(sort === 'title' ? 'date' : 'title')}>Sort: {sort}</Button>
        </div>
        {visible.length === 0 && <p className="text-sm text-muted">No collections yet.</p>}
        <ul className="space-y-2" data-testid="collection-list">
          {visible.map((c) => (
            <li key={c.id} className="rounded-xl border p-3" data-testid="collection-row">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{c.title ?? 'Untitled'}</span>
                <span className="ml-auto flex flex-wrap gap-2">
                  <Button onClick={() => { setEditing(c.id ?? null); setTitle(c.title ?? ''); setDescription(c.description ?? ''); setCover(c.coverAttachmentId ?? ''); }}>Edit</Button>
                  {confirmDelete === c.id
                    ? <><Button onClick={() => void source.deleteCollection(c.id!).then(() => { setConfirmDelete(null); load(); }).catch((e) => setMessage(String(e)))}>Confirm delete</Button><Button onClick={() => setConfirmDelete(null)}>Cancel</Button></>
                    : <Button onClick={() => setConfirmDelete(c.id ?? null)}>Delete</Button>}
                </span>
              </div>
              {c.description && <p className="mt-1 text-sm text-muted">{c.description}</p>}
              <p className="mt-1 text-xs text-muted">{(members[c.id ?? ''] ?? []).length} member(s) · originals stay intact</p>
              <ul className="mt-2 space-y-1">
                {(members[c.id ?? ''] ?? []).map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm" data-testid="collection-member">
                    <span>{m.title ?? 'Untitled'}</span>
                    <Button onClick={() => void source.removeEntryFromCollection(c.id!, m.id!).then(load)}>Remove</Button>
                  </li>
                ))}
              </ul>
              {editing === c.id && (
                <div className="mt-2 flex gap-2">
                  <Input aria-label="Member entry id" placeholder="Entry id to add" value={memberId} onChange={(e) => setMemberId(e.target.value)} />
                  <Button onClick={() => void addMember(c.id!)}>Add member</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {trash.length > 0 && (
        <Card className="p-5">
          <h3 className="m-title mb-2">Trash</h3>
          <ul className="space-y-2">
            {trash.map((row) => (
              <li key={row.id} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
                <span>{row.entry.title ?? 'Untitled'}</span>
                <span className="ml-auto flex gap-2">
                  <Button onClick={() => void source.restoreFromTrash(row.id).then(load)}>Restore</Button>
                  <Button onClick={() => setConfirmPurge(row.id)}>Delete permanently</Button>
                </span>
                {confirmPurge === row.id && (
                  <ConfirmDelete
                    message={`Permanently delete “${row.entry.title ?? 'Untitled'}”?`}
                    onCancel={() => setConfirmPurge(null)}
                    onConfirm={() => { void source.permanentlyDeleteTrash(row.id).then(() => { setConfirmPurge(null); load(); }); }}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
