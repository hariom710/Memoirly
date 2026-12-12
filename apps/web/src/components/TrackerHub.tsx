import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Input, Label } from './ui.js';
import { watchLockEvents } from '../lib/lock-events.js';
import { TRACKERS, type TrackerConfig, type TrackerSource, type TrackerValue } from '../lib/trackers.js';
import { recordAction } from '../lib/action-history.js';

type Status = 'loading' | 'ready' | 'error';
type RecordRow = { id: string; value: TrackerValue };

/** Unified Phase 3 tracker screen: real local encrypted CRUD for all 11 life modules. */
export function TrackerHub({ source }: { source: TrackerSource }) {
  const [activeId, setActiveId] = useState<string>(TRACKERS[0]!.id);
  const config: TrackerConfig = TRACKERS.find((t) => t.id === activeId) ?? TRACKERS[0]!;
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // Avoid late async writes after unmount. Reset on mount so StrictMode's
  // setup → cleanup → setup cycle cannot leave the flag permanently false.
  const alive = useRef(true);
  const refreshSeq = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const refresh = useCallback(() => {
    const seq = ++refreshSeq.current;
    setStatus('loading');
    source.listTrackerValues<TrackerValue>(config.kind)
      .then((list) => { if (alive.current && seq === refreshSeq.current) { setRows(list); setStatus('ready'); } })
      .catch((error) => { if (alive.current && seq === refreshSeq.current) { setMessage(String(error)); setStatus('error'); } });
  }, [source, config.kind]);

  useEffect(() => { setForm({}); setEditing(null); setConfirmDelete(null); setMessage(''); refresh(); }, [refresh]);

  useEffect(() => {
    const quickCreate = (event: Event) => {
      if ((event as CustomEvent<{ kind: string }>).detail?.kind === 'mood') {
        setActiveId(TRACKERS.find((tracker) => tracker.id === 'mood')?.id ?? TRACKERS[0]!.id);
      }
    };
    window.addEventListener('memoirly-quick-create', quickCreate);
    return () => window.removeEventListener('memoirly-quick-create', quickCreate);
  }, []);

  // Clear decrypted tracker state when the vault locks
  useEffect(() => watchLockEvents(() => {
    setRows([]); setForm({}); setEditing(null); setConfirmDelete(null); setStatus('loading'); setMessage('Vault locked.');
  }), []);

  const submit = async () => {
    const missing = config.fields.filter((f) => f.required && !String(form[f.key] ?? '').trim());
    if (missing.length) { setMessage(`Please fill in: ${missing.map((f) => f.label).join(', ')}`); return; }
    try {
      setMessage('Saving…');
      if (editing) {
        const original = rows.find((r) => r.id === editing);
        if (!original) throw new Error('Record not found');
        // Preserve the record's original date; fromForm uses today() for
        // trackers without a date field and must not rewrite analytics dates.
        const value = {
          ...original.value,
          ...config.fromForm(form),
          date: original.value.date,
          createdAt: original.value.createdAt,
        };
        await source.updateTrackerRecord(editing, config.kind, value);
        const previous = original.value;
        recordAction({
          label: `${config.label} updated`,
          undo: async () => { await source.updateTrackerRecord(editing!, config.kind, previous); refresh(); },
          redo: async () => { await source.updateTrackerRecord(editing!, config.kind, value); refresh(); },
        });
        setMessage(`${config.label} updated.`);
      } else {
        await config.create(source, form);
        setMessage(`${config.label} saved.`);
      }
      if (!alive.current) return;
      setForm({}); setEditing(null); refresh();
    } catch (error) { if (alive.current) setMessage(String(error)); }
  };

  const edit = (row: RecordRow) => { setEditing(row.id); setForm(config.toForm(row.value)); };
  const remove = async (id: string) => {
    try {
      // Reversible encrypted soft-delete: undo restores, redo re-trashes.
      const trashId = await source.moveTrackerToTrash(id, config.kind);
      if (!alive.current) return;
      recordAction({
        label: `${config.label} deleted`,
        toast: true,
        targets: [id],
        undo: async () => { await source.restoreTrackerFromTrash(trashId); refresh(); },
        redo: async () => { await source.moveTrackerToTrash(id, config.kind); refresh(); },
      });
      setRows((prev) => prev.filter((row) => row.id !== id));
      setMessage(`${config.label} moved to Recently Deleted.`);
      setConfirmDelete(null);
      refresh();
    } catch (error) { if (alive.current) setMessage(String(error)); }
  };

  return (
    <div className="space-y-4" data-testid="tracker-hub">
      <nav aria-label="Life trackers" className="flex flex-wrap gap-2">
        {TRACKERS.map((t) => (
          <Button key={t.id} aria-current={t.id === activeId ? 'page' : undefined} data-module={t.id}
            className={t.id === activeId ? 'm-module-chip' : 'm-module-wash'}
            onClick={() => setActiveId(t.id)}>{t.label}</Button>
        ))}
      </nav>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="m-title m-module-accent" data-module={config.id}>{config.label}</h2>
          <span className="text-sm text-muted" data-testid="tracker-stat">{status === 'ready' ? config.stat(rows.map((r) => r.value)) : ''}</span>
        </div>

        {message && <p role="status" data-module={config.id} className="mb-3 m-module-wash rounded-xl p-3 text-sm">{message}</p>}
        {status === 'loading' && <p role="status" className="text-sm text-muted">Loading…</p>}
        {status === 'error' && <p role="alert" className="text-sm text-danger">Could not load {config.label}.</p>}

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {config.fields.map((field) => (
            <div key={field.key}>
              <Label htmlFor={`tracker-${field.key}`}>{field.label}</Label>
              {field.type === 'textarea' ? (
                <textarea id={`tracker-${field.key}`} aria-label={field.label} required={field.required} className="w-full rounded-xl border p-2"
                  value={str(form[field.key])} onChange={(e) => setForm({ ...form, [field.key]: e.target.value })} />
              ) : field.type === 'checkbox' ? (
                <input id={`tracker-${field.key}`} aria-label={field.label} type="checkbox" checked={Boolean(form[field.key])}
                  onChange={(e) => setForm({ ...form, [field.key]: e.target.checked })} />
              ) : (
                <Input id={`tracker-${field.key}`} aria-label={field.label} required={field.required} type={field.type} placeholder={field.placeholder}
                  value={str(form[field.key])} onChange={(e) => setForm({ ...form, [field.key]: field.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value })} />
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => void submit()}>{editing ? 'Update' : 'Save'}</Button>
          {editing && <Button onClick={() => { setEditing(null); setForm({}); }}>Cancel edit</Button>}
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="m-title mb-2">History</h3>
        {status === 'ready' && rows.length === 0 && <p data-module={config.id} className="m-module-accent text-sm">No {config.label.toLowerCase()} entries yet.</p>}
        <ul className="space-y-2" data-testid="tracker-list">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-2 rounded-xl border p-2 text-sm" data-testid="tracker-row">
              {config.id === 'mood' && <span className="m-mood-dot" data-mood={str(row.value.mood).trim().toLowerCase()} aria-hidden="true" />}
              <span className="font-medium">{config.title(row.value)}</span>
              <span className="ml-auto flex gap-2">
                <Button onClick={() => edit(row)}>Edit</Button>
                {confirmDelete === row.id ? (
                  <><Button onClick={() => void remove(row.id)}>Confirm</Button><Button onClick={() => setConfirmDelete(null)}>Cancel</Button></>
                ) : <Button onClick={() => setConfirmDelete(row.id)}>Delete</Button>}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function str(v: unknown): string { return v == null ? '' : String(v); }
