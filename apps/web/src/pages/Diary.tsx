import { FORMAT_VERSION } from '@memoirly/crypto';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseISO } from 'date-fns';
import { CalendarDays, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { Button, ConfirmDelete } from '../components/ui.js';
import { loadAppearance } from '../lib/appearance.js';
import { ApiError, api, put } from '../lib/api.js';
import { decryptString, encryptString } from '../lib/crypto-client.js';
import { dateKey, displayDate, monthLabel } from '../lib/date.js';
import { canApplyServerContent } from '../lib/draft.js';
import { clearWrite, markConflicted, mergeBoth, pendingWrites, queueWrite, rowsToFlush, type PendingWrite } from '../lib/outbox.js';
import { useSession } from '../lib/session.js';

interface Entry {
  date: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  version: number;
  updatedAt: string;
}

interface ConflictState {
  date: string;
  mine: { content: string; food: string };
  server: { content: string; food: string };
  serverVersion: number;
}

const emptyDraft = { content: '', food: '' };
const KEPT_NOTICE = 'Your version was kept locally — choose which one to keep below.';
const CHANGED_AGAIN_NOTICE = 'The saved version changed again — choose which one to keep below.';

async function fetchEntryOrNull(date: string): Promise<Entry | null> {
  try {
    return await api<Entry>(`/entries/${date}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export default function Diary() {
  const weekStartsOn = loadAppearance().weekStart;
  const queryClient = useQueryClient();
  const keys = useSession((state) => state.keys);
  const username = useSession((state) => state.username);
  const selectedDate = useSession((state) => state.selectedDate);
  const selectDate = useSession((state) => state.selectDate);

  const [draft, setDraft] = useState(emptyDraft);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [viewMonth, setViewMonth] = useState(() => parseISO(selectedDate));
  const lastSaved = useRef<string>(JSON.stringify(emptyDraft));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const draftDateRef = useRef(selectedDate);
  const conflictRef = useRef<ConflictState | null>(null);
  conflictRef.current = conflict;

  const datesQuery = useQuery({
    queryKey: ['dates'],
    queryFn: () => api<{ dates: string[] }>('/entries'),
    enabled: !!keys,
  });

  const entryQuery = useQuery({
    queryKey: ['entry', selectedDate, username],
    queryFn: async () => {
      try {
        return await api<Entry>(`/entries/${selectedDate}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    enabled: !!keys,
  });

  // Load server data into the editor — never over a dirty draft or an outbox row.
  // `loaded` must be set on every path, otherwise autosave never arms (typing
  // before the first load completes would silently disable saving).
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!keys || entryQuery.isLoading) return;
      const date = selectedDate;
      const row = (await pendingWrites()).find((write) => write.date === date);
      if (cancelled) return;

      if (row) {
        // The outbox shields this date from server data.
        let mine: { content: string; food: string };
        try {
          mine = {
            content: await decryptString(keys.content, row.contentCt),
            food: row.foodCt ? await decryptString(keys.food, row.foodCt) : '',
          };
        } catch {
          if (!cancelled) {
            setNotice('This entry could not be decrypted with the current key.');
            setLoaded(true);
          }
          return;
        }
        if (cancelled) return;
        // Fresh check: the user may have typed while we were decrypting.
        const dirty =
          draftDateRef.current === date &&
          JSON.stringify(draftRef.current) !== lastSaved.current;
        draftDateRef.current = date;
        if (!dirty) setDraft(mine);
        lastSaved.current = JSON.stringify(mine);
        setVersion(row.version ?? 0);
        setLoaded(true);
        if (row.status === 'conflicted') {
          try {
            const server = {
              content: row.serverContentCt
                ? await decryptString(keys.content, row.serverContentCt)
                : '',
              food: row.serverFoodCt
                ? await decryptString(keys.food, row.serverFoodCt)
                : '',
            };
            if (cancelled) return;
            setConflict({
              date,
              mine: dirty ? draftRef.current : mine,
              server,
              serverVersion: row.serverVersion ?? 0,
            });
            setNotice(KEPT_NOTICE);
          } catch {
            if (!cancelled) setNotice('This entry could not be decrypted with the current key.');
          }
        }
        return;
      }

      const entry = entryQuery.data ?? null;
      let next = emptyDraft;
      let nextVersion = 0;
      if (entry) {
        try {
          next = {
            content: await decryptString(keys.content, entry.contentCt),
            food: entry.foodCt ? await decryptString(keys.food, entry.foodCt) : '',
          };
          nextVersion = entry.version;
        } catch {
          if (!cancelled) {
            setNotice('This entry could not be decrypted with the current key.');
            setLoaded(true);
          }
          return;
        }
      }
      if (cancelled) return;
      const applyServer = canApplyServerContent({
        draftDate: draftDateRef.current,
        date,
        draftJson: JSON.stringify(draftRef.current),
        lastSavedJson: lastSaved.current,
        hasOutboxRow: false,
      });
      const dateChanged = draftDateRef.current !== date;
      draftDateRef.current = date;
      // Keep whatever the user typed while this was loading; only refresh the
      // save base (lastSaved) and the If-Match version so the next autosave
      // goes through the normal conflict check instead of a blind overwrite.
      if (applyServer) setDraft(next);
      lastSaved.current = JSON.stringify(next);
      setVersion(nextVersion);
      setLoaded(true);
      if (dateChanged) setNotice('');
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [keys, entryQuery.data, entryQuery.isLoading, selectedDate]);

  const saveNow = useCallback(async () => {
    if (!keys) return;
    const date = selectedDate;
    // While a conflict is open for this date the editor is locked, nothing is written.
    if (conflictRef.current && conflictRef.current.date === date) return;
    const serialized = JSON.stringify(draft);
    if (serialized === lastSaved.current) return;

    const payload = {
      contentCt: await encryptString(keys.content, draft.content),
      foodCt: draft.food ? await encryptString(keys.food, draft.food) : null,
      formatVersion: FORMAT_VERSION,
    };
    try {
      const { data } = await put<Entry>(
        `/entries/${date}`,
        payload,
        version > 0 ? `"${version}"` : undefined,
      );
      draftDateRef.current = date;
      setVersion(data.version);
      lastSaved.current = serialized;
      // This direct save supersedes any queued row for the date.
      await clearWrite(date);
      setNotice('');
      queryClient.setQueryData(['entry', date, username], data);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    } catch (error) {
      const isConflict = error instanceof ApiError && error.status === 409;
      if (!isConflict) {
        await queueWrite({ date, ...payload, version: version || undefined });
        const existing = queryClient.getQueryData<{ dates: string[] }>(['dates']);
        if (existing && !existing.dates.includes(date)) {
          queryClient.setQueryData(['dates'], { dates: [...existing.dates, date] });
        }
        setNotice('Saved offline. It will sync when you reconnect.');
        return;
      }
      // Version conflict: snapshot the server, freeze my version in the outbox, ask the user.
      let server: Entry | null;
      try {
        server = await fetchEntryOrNull(date);
      } catch {
        // Network died while snapshotting — keep it pending; the flush will classify it later.
        await queueWrite({ date, ...payload, version: version || undefined });
        setNotice('Saved offline. It will sync when you reconnect.');
        return;
      }
      const serverContent = server
        ? await decryptString(keys.content, server.contentCt).catch(() => '')
        : '';
      const serverFood = server?.foodCt
        ? await decryptString(keys.food, server.foodCt).catch(() => '')
        : '';
      await queueWrite({
        date,
        ...payload,
        version: version || undefined,
        status: 'conflicted',
        serverContentCt: server?.contentCt ?? null,
        serverFoodCt: server?.foodCt ?? null,
        serverVersion: server?.version ?? 0,
      });
      draftDateRef.current = date;
      setConflict({
        date,
        mine: { content: draft.content, food: draft.food },
        server: { content: serverContent, food: serverFood },
        serverVersion: server?.version ?? 0,
      });
      setNotice(KEPT_NOTICE);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    }
  }, [keys, draft, selectedDate, version, queryClient, username]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void saveNow(), 800);
    return () => clearTimeout(timer);
  }, [draft, loaded, saveNow]);

  // A conflict found while flushing must open the UI directly: the refetch that
  // follows returns the same entry, so react-query's structural sharing does not
  // change entryQuery.data and the load effect would never re-read the outbox.
  const showConflict = async (write: PendingWrite, server: Entry | null) => {
    if (!keys || write.date !== selectedDate) return;
    const mineContent = await decryptString(keys.content, write.contentCt).catch(() => '');
    const mineFood = write.foodCt
      ? await decryptString(keys.food, write.foodCt).catch(() => '')
      : '';
    const serverContent = server?.contentCt
      ? await decryptString(keys.content, server.contentCt).catch(() => '')
      : '';
    const serverFood = server?.foodCt
      ? await decryptString(keys.food, server.foodCt).catch(() => '')
      : '';
    const dirty =
      draftDateRef.current === write.date &&
      JSON.stringify(draftRef.current) !== lastSaved.current;
    const mine = dirty
      ? { content: draftRef.current.content, food: draftRef.current.food }
      : { content: mineContent, food: mineFood };
    draftDateRef.current = write.date;
    if (!dirty) setDraft(mine);
    lastSaved.current = JSON.stringify(mine);
    setVersion(write.version ?? 0);
    setConflict({
      date: write.date,
      mine,
      server: { content: serverContent, food: serverFood },
      serverVersion: server?.version ?? 0,
    });
    setNotice(KEPT_NOTICE);
  };

  // Flush pending rows; conflicted rows are never retried automatically.
  useEffect(() => {
    let cancelled = false;
    const flush = async () => {
      if (!navigator.onLine || !keys || cancelled) return;
      for (const write of rowsToFlush(await pendingWrites())) {
        if (cancelled) return;
        try {
          // A row without a base version means "I created this": if the server
          // has an entry now, someone else wrote it first — conflict, not overwrite.
          if (!write.version) {
            const existing = await fetchEntryOrNull(write.date);
            if (existing) {
              await queueWrite(
                markConflicted(write, {
                  contentCt: existing.contentCt,
                  foodCt: existing.foodCt,
                  version: existing.version,
                }),
              );
              await showConflict(write, existing);
              continue;
            }
          }
          const { data } = await put<Entry>(
            `/entries/${write.date}`,
            {
              contentCt: write.contentCt,
              foodCt: write.foodCt,
              formatVersion: write.formatVersion,
            },
            write.version ? `"${write.version}"` : undefined,
          );
          if (cancelled) return;
          await clearWrite(write.date);
          if (cancelled) return;
          queryClient.setQueryData(['entry', write.date, username], data);
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 409)) break;
          try {
            const server = await fetchEntryOrNull(write.date);
            // A 409 against our own just-saved content is not a conflict: drop the row.
            if (server) {
              const same =
                (await decryptString(keys.content, server.contentCt).catch(() => null)) ===
                  (await decryptString(keys.content, write.contentCt).catch(() => null)) &&
                (server.foodCt
                  ? await decryptString(keys.food, server.foodCt).catch(() => null)
                  : null) ===
                  (write.foodCt
                    ? await decryptString(keys.food, write.foodCt).catch(() => null)
                    : null);
              if (same) {
                await clearWrite(write.date);
                queryClient.setQueryData(['entry', write.date, username], server);
                continue;
              }
            }
            await queueWrite(
              markConflicted(write, {
                contentCt: server?.contentCt ?? null,
                foodCt: server?.foodCt ?? null,
                version: server?.version ?? 0,
              }),
            );
            await showConflict(write, server);
          } catch {
            break;
          }
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    };
    void flush();
    window.addEventListener('online', flush);
    return () => { cancelled = true; window.removeEventListener('online', flush); };
  }, [queryClient, username, selectedDate, keys]);

  const resolveKeep = async (mode: 'mine' | 'both') => {
    const current = conflictRef.current;
    if (!current || !keys) return;
    const date = current.date;
    let server: Entry | null;
    try {
      server = await fetchEntryOrNull(date);
    } catch {
      setNotice('Could not reach the server — your version is still kept.');
      return;
    }
    const serverContent = server
      ? await decryptString(keys.content, server.contentCt).catch(() => '')
      : '';
    const serverFood = server?.foodCt
      ? await decryptString(keys.food, server.foodCt).catch(() => '')
      : '';
    const base = { content: draftRef.current.content, food: draftRef.current.food };
    const next =
      mode === 'mine'
        ? base
        : { content: mergeBoth(base.content, serverContent), food: mergeBoth(base.food, serverFood) };
    const payload = {
      contentCt: await encryptString(keys.content, next.content),
      foodCt: next.food ? await encryptString(keys.food, next.food) : null,
      formatVersion: FORMAT_VERSION,
    };
    try {
      // Rebase onto the current server version, then save.
      const { data } = await put<Entry>(
        `/entries/${date}`,
        payload,
        server?.version ? `"${server.version}"` : undefined,
      );
      await clearWrite(date);
      draftDateRef.current = date;
      setDraft(next);
      lastSaved.current = JSON.stringify(next);
      setVersion(data.version);
      setConflict(null);
      setNotice('');
      queryClient.setQueryData(['entry', date, username], data);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          const fresh = await fetchEntryOrNull(date);
          await queueWrite(
            markConflicted(
              { date, ...payload, version: server?.version || undefined },
              {
                contentCt: fresh?.contentCt ?? null,
                foodCt: fresh?.foodCt ?? null,
                version: fresh?.version ?? 0,
              },
            ),
          );
          const freshContent = fresh
            ? await decryptString(keys.content, fresh.contentCt).catch(() => '')
            : '';
          const freshFood = fresh?.foodCt
            ? await decryptString(keys.food, fresh.foodCt).catch(() => '')
            : '';
          setConflict({
            date,
            mine: next,
            server: { content: freshContent, food: freshFood },
            serverVersion: fresh?.version ?? 0,
          });
          setNotice(CHANGED_AGAIN_NOTICE);
        } catch {
          setNotice('Could not refresh the saved version — your version is still kept.');
        }
        return;
      }
      setNotice('Could not save — check your connection. Your version is still kept.');
    }
  };

  const resolveUseServer = async () => {
    const current = conflictRef.current;
    if (!current || !keys) return;
    const date = current.date;
    let server: Entry | null;
    try {
      server = await fetchEntryOrNull(date);
    } catch {
      setNotice('Could not reach the server — your version is still kept.');
      return;
    }
    const content = server
      ? await decryptString(keys.content, server.contentCt).catch(() => '')
      : '';
    const food = server?.foodCt
      ? await decryptString(keys.food, server.foodCt).catch(() => '')
      : '';
    const next = { content, food };
    await clearWrite(date);
    draftDateRef.current = date;
    setDraft(next);
    lastSaved.current = JSON.stringify(next);
    setVersion(server?.version ?? 0);
    setConflict(null);
    setNotice(server ? 'Using the saved version.' : 'The saved version was empty — using it.');
    queryClient.setQueryData(['entry', date, username], server);
    void queryClient.invalidateQueries({ queryKey: ['dates'] });
  };

  const remove = useMutation({
    mutationFn: () => api(`/entries/${selectedDate}`, { method: 'DELETE' }),
    onSuccess: () => {
      // A queued row would resurrect the entry on the next flush.
      void clearWrite(selectedDate);
      setDraft(emptyDraft);
      setVersion(0);
      lastSaved.current = JSON.stringify(emptyDraft);
      void queryClient.invalidateQueries({ queryKey: ['entry', selectedDate, username] });
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    },
  });

  const writtenDays = (datesQuery.data?.dates ?? []).map((date) => parseISO(date));
  const status = queryClient.getQueryData<{ dates: string[] }>(['dates'])?.dates ?? [];
  const conflictHere = !!conflict && conflict.date === selectedDate;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[380px_1fr]">
      <section className="m-card p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="m-title flex items-center gap-2">
            <CalendarDays size={20} className="text-brand" />
            {monthLabel(viewMonth.getFullYear(), viewMonth.getMonth())}
          </h2>
        </div>
        <DayPicker
          weekStartsOn={weekStartsOn}
          mode="single"
          selected={parseISO(selectedDate)}
          month={viewMonth}
          onMonthChange={setViewMonth}
          onSelect={(date) => {
            if (!date) return;
            void saveNow().then(() => selectDate(dateKey(date)));
          }}
          modifiers={{ written: writtenDays }}
          modifiersClassNames={{ written: 'bg-lavender text-ink font-semibold ring-1 ring-brand/60' }}
          classNames={{
            months: 'flex',
            month: 'w-full',
            caption: 'hidden',
            weekdays: 'grid grid-cols-7 text-xs text-muted',
            weekday: 'py-2 text-center',
            month_grid: 'grid grid-cols-7 gap-1',
            day: 'h-10 rounded-xl text-center hover:bg-brand/10',
            selected: 'bg-brand text-on-accent',
            today: 'ring-2 ring-brand/40',
            outside: 'opacity-30',
          }}
        />
        <p className="mt-4 text-center text-xs text-muted">Lavender = written · outline = empty</p>
        {datesQuery.isError && <p className="mt-2 text-sm text-danger">Could not load the calendar.</p>}
      </section>

      <section className="m-card p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="m-title text-brand">{displayDate(selectedDate)}</h2>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={conflictHere}
            className="rounded-xl p-2 text-muted hover:bg-[color:var(--m-danger-soft)] hover:text-danger disabled:opacity-40"
            aria-label="Delete entry"
            title={status.includes(selectedDate) ? 'Delete entry' : 'No entry yet'}
          >
            <Trash2 size={20} />
          </button>
        </div>
        {confirmDelete && (
          <ConfirmDelete
            message={`Permanently delete the entry for ${displayDate(selectedDate)}?`}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() => { setConfirmDelete(false); remove.mutate(); }}
          />
        )}
        {conflictHere && conflict && (
          <div
            role="alertdialog"
            aria-label="Entry conflict"
            className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4"
          >
            <p className="mb-3 text-sm font-semibold text-amber-900">
              Conflict detected — nothing was overwritten. Choose which version to keep.
            </p>
            <div className="mb-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-black/5 bg-surface p-3">
                <p className="mb-1 text-xs font-semibold uppercase text-muted">Your version</p>
                <p className="whitespace-pre-wrap text-sm" data-testid="conflict-mine">
                  {conflict.mine.content || '—'}
                </p>
                {conflict.mine.food && (
                  <p className="mt-2 text-xs text-muted">Food: {conflict.mine.food}</p>
                )}
              </div>
              <div className="rounded-lg border border-black/5 bg-surface p-3">
                <p className="mb-1 text-xs font-semibold uppercase text-muted">Saved version</p>
                <p className="whitespace-pre-wrap text-sm" data-testid="conflict-server">
                  {conflict.server.content || '—'}
                </p>
                {conflict.server.food && (
                  <p className="mt-2 text-xs text-muted">Food: {conflict.server.food}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void resolveKeep('mine')}>Keep mine</Button>
              <Button onClick={() => void resolveUseServer()}>Use server version</Button>
              <Button onClick={() => void resolveKeep('both')}>Keep both</Button>
            </div>
          </div>
        )}
        <input
          aria-label="Food log"
          className="mb-4 w-full rounded-xl border border-black/5 bg-paper px-4 py-3 outline-none focus:border-brand disabled:bg-black/5"
          placeholder="What did you eat today?"
          value={draft.food}
          disabled={conflictHere}
          onChange={(event) => setDraft((current) => ({ ...current, food: event.target.value }))}
        />
        <textarea
          aria-label="Diary entry"
          className="h-[46vh] w-full resize-none rounded-xl border border-black/5 bg-paper p-4 outline-none focus:border-brand disabled:bg-black/5"
          placeholder="Capture a thought, preserve a memory…"
          value={draft.content}
          disabled={conflictHere}
          onChange={(event) => setDraft((current) => ({ ...current, content: event.target.value }))}
        />
        <p className="mt-2 text-sm text-muted">
          {notice || (loaded ? 'Autosaves 0.8s after you stop typing.' : 'Decrypting…')}
        </p>
      </section>
    </div>
  );
}
