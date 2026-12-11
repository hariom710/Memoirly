import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Entry } from '@memoirly/vault';
import type { CapsuleSource } from '../lib/capsule-source.js';
import type { JournalSource } from '../lib/journal-source.js';
import { todayKey } from '../lib/date.js';
import { watchLockEvents } from '../lib/lock-events.js';
import { Button, Card, ConfirmDelete, ErrorText, Input, Label } from './ui.js';
import { RichTextEditor } from './RichTextEditor.js';
import { AttachmentUpload } from './AttachmentUpload.js';

type CapsuleState = 'scheduled' | 'ready' | 'opened';
type TrashRow = { id: string; deletedAt: string; entry: Entry };

function stateOf(capsule: Entry, today: string): CapsuleState {
  if (capsule.openedAt) return 'opened';
  return (capsule.openingDate ?? '9999-12-31') > today ? 'scheduled' : 'ready';
}

function daysUntil(openingDate: string | undefined, today: string): number {
  if (!openingDate) return 0;
  const a = new Date(`${today}T00:00:00`);
  const b = new Date(`${openingDate}T00:00:00`);
  return Math.max(0, Math.ceil((b.getTime() - a.getTime()) / 86400000));
}

/** Local Time Capsule screen: encrypted letters, date-restricted opening, trash. */
export function TimeCapsuleScreen({ source, journalSource }: { source: CapsuleSource; journalSource: JournalSource }) {
  const [capsules, setCapsules] = useState<Entry[]>([]);
  const [trash, setTrash] = useState<TrashRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState('');
  const [letter, setLetter] = useState('');
  const [openingDate, setOpeningDate] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'date' | 'title'>('date');
  const today = todayKey();

  const load = useCallback(() => {
    setStatus('loading');
    Promise.all([source.listTimeCapsules(), source.listTrash()])
      .then(([list, trashed]) => {
        setCapsules(list);
        setTrash(trashed.filter((row) => row.entry?.kind === 'timecapsule') as TrashRow[]);
        setStatus('ready');
      })
      .catch((error) => { setMessage(String(error)); setStatus('error'); });
  }, [source]);

  useEffect(() => { load(); }, [load]);

  // Clear decrypted state and previews when the vault locks
  useEffect(() => watchLockEvents(() => {
    setCapsules([]); setTrash([]); setLetter(''); setAttachments([]);
    setTitle(''); setOpeningDate('');
    setEditing(null); setConfirmOpen(null); setConfirmDelete(null); setConfirmPurge(null);
    setStatus('loading'); setMessage('Vault locked.');
  }), []);

  const reset = () => { setTitle(''); setLetter(''); setOpeningDate(''); setAttachments([]); setEditing(null); };

  const save = async () => {
    try {
      setMessage('Saving…');
      if (!title.trim()) throw new Error('Please enter a title');
      if (!openingDate || !/^\d{4}-\d{2}-\d{2}$/.test(openingDate)) throw new Error('Please choose a valid opening date');
      if (editing) {
        await source.updateTimeCapsule(editing, { title, content: letter, openingDate, attachments });
        setMessage('Capsule updated.');
      } else {
        await source.createTimeCapsule(today, { title, content: letter, openingDate, attachments });
        setMessage('Capsule saved.');
      }
      reset(); load();
    } catch (error) { setMessage(String(error)); }
  };

  const edit = (capsule: Entry) => {
    if (capsule.openedAt) return;
    setEditing(capsule.id ?? null);
    setTitle(capsule.title ?? '');
    setLetter(capsule.content ?? '');
    setOpeningDate(capsule.openingDate ?? '');
    setAttachments(capsule.attachments ?? []);
  };

  const open = async (id: string) => {
    try { setMessage('Opening…'); await source.openTimeCapsule(id); setMessage('Capsule opened. Letter revealed below.'); setConfirmOpen(null); load(); }
    catch (error) { setMessage(String(error)); }
  };

  const remove = async (id: string) => {
    try { await source.moveToTrash(id); setMessage('Capsule moved to trash.'); setConfirmDelete(null); load(); }
    catch (error) { setMessage(String(error)); }
  };

  const restore = async (trashId: string) => {
    try { await source.restoreFromTrash(trashId); setMessage('Capsule restored.'); load(); }
    catch (error) { setMessage(String(error)); }
  };

  const purge = async (trashId: string) => {
    try { await source.permanentlyDeleteTrash(trashId); setMessage('Capsule permanently deleted.'); load(); }
    catch (error) { setMessage(String(error)); }
  };

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = capsules.filter((c) => !needle || (c.title ?? '').toLowerCase().includes(needle));
    return [...list].sort((a, b) => sort === 'title'
      ? (a.title ?? '').localeCompare(b.title ?? '')
      : (a.openingDate ?? '').localeCompare(b.openingDate ?? ''));
  }, [capsules, search, sort]);

  return (
    <div className="space-y-4" data-testid="time-capsule-screen">
      <p className="rounded-xl bg-lavender p-3 text-xs text-ink">
        The opening date is an application-level restriction, not a cryptographic time lock. Sealed letters stay encrypted on this device and are never rendered before opening.
      </p>

      <Card className="p-5">
        <h2 className="m-title mb-3">{editing ? 'Edit capsule' : 'Create a time capsule'}</h2>
        {message && <p role="status" className="mb-3 rounded-xl bg-lavender p-3 text-sm">{message}</p>}
        {status === 'loading' && <p role="status" className="text-sm text-muted">Loading…</p>}
        {status === 'error' && <ErrorText>Could not load capsules.</ErrorText>}
        <div className="grid gap-3 md:grid-cols-2">
          <div><Label htmlFor="capsule-title">Title</Label><Input id="capsule-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><Label htmlFor="capsule-date">Opening date</Label><Input id="capsule-date" type="date" min={today} value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></div>
        </div>
        <div className="mt-3"><RichTextEditor value={letter} onChange={setLetter} label="Letter" /></div>
        <div className="mt-3">
          <AttachmentUpload source={journalSource} onAttach={(r) => setAttachments((p) => [...p, r.id])} onError={setMessage} existingNames={[]} />
          {attachments.length > 0 && <p className="mt-1 text-xs text-muted">{attachments.length} encrypted attachment(s)</p>}
        </div>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => void save()}>{editing ? 'Update capsule' : 'Create capsule'}</Button>
          {editing && <Button onClick={reset}>Cancel edit</Button>}
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap gap-2">
          <Input aria-label="Search capsules" placeholder="Search titles" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button onClick={() => setSort(sort === 'date' ? 'title' : 'date')}>Sort: {sort}</Button>
        </div>
        {visible.length === 0 && <p className="text-sm text-muted">No capsules yet. Seal a letter for a future date.</p>}
        <ul className="space-y-2" data-testid="capsule-list">
          {visible.map((capsule) => {
            const state = stateOf(capsule, today);
            const days = daysUntil(capsule.openingDate, today);
            return (
              <li key={capsule.id} className="rounded-xl border p-3" data-testid="capsule-row">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium" data-testid="capsule-title-text">{capsule.title ?? 'Untitled'}</span>
                  <span className="rounded-full bg-lavender px-2 py-0.5 text-xs" data-testid="capsule-state">{state}</span>
                  {state === 'scheduled' && <span className="text-xs text-muted" data-testid="capsule-countdown">{days} day{days === 1 ? '' : 's'} remaining</span>}
                  {state === 'ready' && <span className="text-xs text-muted">Ready to open</span>}
                  <span className="ml-auto flex flex-wrap gap-2">
                    {state !== 'opened' && <Button onClick={() => edit(capsule)}>Edit</Button>}
                    {state === 'ready' && (confirmOpen === capsule.id
                      ? <><Button onClick={() => void open(capsule.id!)}>Confirm opening</Button><Button onClick={() => setConfirmOpen(null)}>Cancel</Button></>
                      : <Button onClick={() => setConfirmOpen(capsule.id ?? null)}>Open</Button>)}
                    {confirmDelete === capsule.id
                      ? <><Button onClick={() => void remove(capsule.id!)}>Confirm delete</Button><Button onClick={() => setConfirmDelete(null)}>Cancel</Button></>
                      : <Button onClick={() => setConfirmDelete(capsule.id ?? null)}>Move to trash</Button>}
                  </span>
                </div>
                {state === 'opened' && (
                  <div className="mt-2 text-sm" data-testid="capsule-letter">
                    {capsule.content}
                    {(capsule.attachments ?? []).length > 0 && <p className="text-xs text-muted">{(capsule.attachments ?? []).length} attachment(s) preserved</p>}
                  </div>
                )}
              </li>
            );
          })}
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
                  <Button onClick={() => void restore(row.id)}>Restore</Button>
                  <Button onClick={() => setConfirmPurge(row.id)}>Delete permanently</Button>
                </span>
                {confirmPurge === row.id && (
                  <ConfirmDelete
                    message={`Permanently delete “${row.entry.title ?? 'Untitled'}”?`}
                    onCancel={() => setConfirmPurge(null)}
                    onConfirm={() => { void purge(row.id).then(() => setConfirmPurge(null)); }}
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
