import { FORMAT_VERSION } from '@memoirly/crypto';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseISO } from 'date-fns';
import { CalendarDays, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { serverJournalSource } from '../lib/server-journal-source.js';
import { copyAttachmentsToDate } from '../lib/attachments.js';
import { duplicateDiaryEntry } from '../lib/entry-duplication.js';
import { recordAction } from '../lib/action-history.js';
import { EntryAttachments } from '../components/EntryAttachments.js';
import { RichTextEditor } from '../components/RichTextEditor.js';
import { readableStats } from '../lib/analytics.js';
import { getSecurityEpoch, useSecurityEpoch } from '../lib/lock-events.js';
import { BUILT_IN_TEMPLATES, type JournalTemplate } from '../lib/templates.js';
import { DiaryBrowse } from '../components/DiaryBrowse.js';
import { EMPTY_DIARY_META, loadDiaryMeta, saveDiaryMeta, type DiaryMeta } from '../lib/diary-meta.js';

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
  const source = useMemo(() => (keys ? serverJournalSource(keys) : null), [keys]);

  const [draft, setDraft] = useState(emptyDraft);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [viewMonth, setViewMonth] = useState(() => parseISO(selectedDate));
  const [duplicateDate, setDuplicateDate] = useState<string>('');
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [showBrowse, setShowBrowse] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'Saving' | 'Saved' | 'Unsaved' | 'Offline' | 'Conflict' | 'Failed'>('Saved');
  const [focusMode, setFocusMode] = useState(false);
  const [navGuard, setNavGuard] = useState<string | null>(null);
  const [draftResume, setDraftResume] = useState<{ content: string; food: string } | null>(null);
  const [templates, setTemplates] = useState<JournalTemplate[]>([...BUILT_IN_TEMPLATES]);
  const [duplicateCopy, setDuplicateCopy] = useState<{ date: string; content: string } | null>(null);
  const [meta, setMeta] = useState<DiaryMeta>({ ...EMPTY_DIARY_META });
  const metaTouched = useRef(false);
  const securityEpoch = useSecurityEpoch();
  const epochAtMount = useRef(securityEpoch);
  const stats = useMemo(() => readableStats(draft.content), [draft.content]);
  const lastSaved = useRef<string>(JSON.stringify(emptyDraft));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const draftDateRef = useRef(selectedDate);
  const conflictRef = useRef<ConflictState | null>(null);
  conflictRef.current = conflict;

  // Lock, logout or vault switch clears every decrypted value held by this screen.
  useEffect(() => {
    if (epochAtMount.current === securityEpoch) return;
    setDraft(emptyDraft);
    setNotice('');
    setConflict(null);
    setVersion(0);
    setDuplicateDate('');
    setFocusMode(false);
    setNavGuard(null);
    setDraftResume(null);
    setMeta({ ...EMPTY_DIARY_META });
    metaTouched.current = false;
    setSaveStatus('Saved');
    lastSaved.current = JSON.stringify(emptyDraft);
  }, [securityEpoch]);

  // Metadata is encrypted in a draft record, never in plaintext or in journal browsing.
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    void loadDiaryMeta(source, selectedDate).then((loaded) => { if (!cancelled) setMeta(loaded); });
    return () => { cancelled = true; };
  }, [source, selectedDate, securityEpoch]);

  useEffect(() => {
    if (!source || !loaded || !metaTouched.current) return;
    const timer = setTimeout(() => void saveDiaryMeta(source, selectedDate, meta).catch(() => {}), 500);
    return () => clearTimeout(timer);
  }, [source, selectedDate, meta, loaded]);

  // Escape exits focus mode without touching the editor state.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && focusMode) { event.preventDefault(); setFocusMode(false); }
      if (event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey) && event.shiftKey) {
        const target = event.target as HTMLElement;
        if (target.closest('input, textarea, [contenteditable="true"]')) return;
        event.preventDefault();
        setFocusMode((current) => !current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  // Templates come from the same encrypted source used by Journal; no second system.
  useEffect(() => {
    if (!source) return;
    void source.templates.list().then((custom) => setTemplates([...BUILT_IN_TEMPLATES, ...custom])).catch(() => {});
  }, [source, securityEpoch]);

  // Offer explicit resume/discard for a durable encrypted outbox draft.
  useEffect(() => {
    if (!keys || !loaded) return;
    let cancelled = false;
    void pendingWrites().then(async (rows) => {
      const row = rows.find((write) => write.date === selectedDate);
      if (!row || cancelled) return;
      try {
        const content = await decryptString(keys.content, row.contentCt);
        const food = row.foodCt ? await decryptString(keys.food, row.foodCt) : '';
        if (!cancelled) setDraftResume({ content, food });
      } catch { /* undecryptable draft is never surfaced */ }
    });
    return () => { cancelled = true; };
  }, [keys, loaded, selectedDate]);

  // Warn before leaving the page with unsaved text.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(draftRef.current) !== lastSaved.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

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
    const epoch = getSecurityEpoch();
    const current = () => getSecurityEpoch() === epoch;
    setSaveStatus('Saving');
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
        if (current()) setSaveStatus('Offline');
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
        if (current()) setSaveStatus('Offline');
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
      if (current()) setSaveStatus('Conflict');
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    }
  }, [keys, draft, selectedDate, version, queryClient, username]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void saveNow(), 800);
    return () => clearTimeout(timer);
  }, [draft, loaded, saveNow]);

  useEffect(() => {
    if (loaded && JSON.stringify(draft) !== lastSaved.current) setSaveStatus('Unsaved');
  }, [draft, loaded]);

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

  // --- Entry duplication (shared Undo/Redo, independent attachment ownership) ---

  const handleDuplicateEntry = async (targetDate: string) => {
    setIsDuplicating(true);
    try {
      const { payload, copiedAttachmentIds } = await duplicateDiaryEntry({
        source, keys, fromDate: selectedDate, toDate: targetDate,
        content: draft.content, food: draft.food, formatVersion: FORMAT_VERSION,
        fetchEntry: fetchEntryOrNull,
        writeEntry: (date, payload) => put<Entry>(`/entries/${date}`, payload, undefined),
        deleteEntry: (date) => api(`/entries/${date}`, { method: 'DELETE' }),
      });

      recordAction({
        label: 'Duplicated entry',
        undo: async () => {
          await api(`/entries/${targetDate}`, { method: 'DELETE' });
          for (const id of copiedAttachmentIds) await source?.moveAttachmentToTrash(id).catch(() => {});
          setNotice('Undo: duplicate removed.');
        },
        redo: async () => {
          await put<Entry>(`/entries/${targetDate}`, payload, undefined);
          if (source) await copyAttachmentsToDate(source, selectedDate, targetDate);
          setNotice('Redo: duplicate restored.');
        },
        toast: true,
      });

      setDuplicateDate('');
      setNotice(`Duplicated entry saved for ${displayDate(targetDate)}.`);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    } catch (cause) {
      setNotice(`Failed to duplicate entry: ${String(cause)}`);
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleDuplicateClick = () => {
    if (duplicateDate === '') setDuplicateDate(selectedDate);
    else setDuplicateCopy({ date: duplicateDate, content: draft.content });
  };

  const confirmDuplicateCopy = async () => {
    if (!duplicateCopy) return;
    const original = draft.content;
    setDraft((current) => ({ ...current, content: duplicateCopy.content }));
    await handleDuplicateEntry(duplicateCopy.date);
    setDraft((current) => ({ ...current, content: original }));
    setDuplicateCopy(null);
  };

  const writtenDays = (datesQuery.data?.dates ?? []).map((date) => parseISO(date));
  const status = queryClient.getQueryData<{ dates: string[] }>(['dates'])?.dates ?? [];
  const conflictHere = !!conflict && conflict.date === selectedDate;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[380px_1fr]">
      <div className="col-span-full flex flex-wrap gap-2" role="group" aria-label="Diary mode" data-testid="diary-mode-switcher">
        <Button className={`m-press min-h-11 ${showBrowse ? 'bg-surface2 text-ink hover:bg-lavender/70' : 'bg-brand text-on-accent'}`} aria-pressed={!showBrowse} onClick={() => setShowBrowse(false)}>Day</Button>
        <Button className={showBrowse ? 'bg-brand text-on-accent' : 'bg-lavender text-ink'} aria-pressed={showBrowse} onClick={() => setShowBrowse(true)}>Browse all entries</Button>
      </div>
      {showBrowse && source && (
        <div className="col-span-full">
          <DiaryBrowse source={source} onOpenDate={(date) => { selectDate(date); setShowBrowse(false); }} />
        </div>
      )}
      {!showBrowse && (
      <>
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
            const target = dateKey(date);
            if (target === selectedDate) return;
            if (JSON.stringify(draftRef.current) !== lastSaved.current) { setNavGuard(target); return; }
            void saveNow().then(() => selectDate(target));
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
          className="m-writing-surface mb-4 w-full px-4 py-3 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60"
          placeholder="What did you eat today?"
          value={draft.food}
          disabled={conflictHere}
          onChange={(event) => setDraft((current) => ({ ...current, food: event.target.value }))}
        />
        <div className="mb-3 grid gap-2 sm:grid-cols-2" data-testid="diary-metadata">
          <label className="text-xs text-muted">Title
            <input aria-label="Entry title" className="m-writing-surface mt-1 w-full px-3 py-2 text-sm" value={meta.title} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, title: event.target.value }); }} />
          </label>
          <label className="text-xs text-muted">Tags (comma separated)
            <input aria-label="Entry tags" className="m-writing-surface mt-1 w-full px-3 py-2 text-sm" value={meta.tags.join(', ')} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, tags: event.target.value.split(',').map((tag) => tag.trim()).filter(Boolean) }); }} />
          </label>
          <label className="text-xs text-muted">Category
            <input aria-label="Entry category" className="m-writing-surface mt-1 w-full px-3 py-2 text-sm" value={meta.category} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, category: event.target.value }); }} />
          </label>
          <label className="text-xs text-muted">Mood
            <input aria-label="Entry mood" className="m-writing-surface mt-1 w-full px-3 py-2 text-sm" value={meta.mood} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, mood: event.target.value }); }} />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={meta.favourite} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, favourite: event.target.checked }); }} /> Favourite</label>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={meta.pinned} onChange={(event) => { metaTouched.current = true; setMeta({ ...meta, pinned: event.target.checked }); }} /> Pinned</label>
        </div>
        <label className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted" htmlFor="diary-template">
          Template
          <select
            id="diary-template"
            aria-label="Apply template"
            className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            value=""
            onChange={(event) => {
              const template = templates.find((item) => item.id === event.target.value);
              if (!template) return;
              setDraft((current) => ({ ...current, content: template.body }));
              setNotice(`Template “${template.name}” loaded. Edit it before saving.`);
            }}
          >
            <option value="">Choose a template…</option>
            {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
          </select>
        </label>
        <RichTextEditor
          value={draft.content}
          onChange={(content) => setDraft((current) => ({ ...current, content }))}
          label="Diary entry"
        />
        <p className="mt-2 text-sm text-muted" role="status" aria-live="polite">
          {notice || (loaded ? `Autosaves 0.8s after you stop typing · ${saveStatus}` : 'Decrypting…')}
        </p>
        <p className="mt-1 text-xs text-muted tabular-nums" data-testid="diary-stats">
          {stats.words} words · {stats.characters} characters · {stats.minutes} min read
        </p>
        <Button className="bg-lavender text-ink" aria-pressed={focusMode} onClick={() => setFocusMode((current) => !current)}>
          {focusMode ? 'Exit focus mode (Esc)' : 'Focus mode (Ctrl+Shift+F)'}
        </Button>
        {draftResume && (
          <div className="m-notice mt-3 flex flex-wrap items-center gap-2 p-3" role="status">
            <span className="text-sm">A saved draft exists for this date.</span>
            <Button onClick={() => { setDraft(draftResume); setDraftResume(null); }}>Resume draft</Button>
            <Button className="bg-lavender text-ink" onClick={async () => { await clearWrite(selectedDate); setDraftResume(null); }}>Discard draft</Button>
          </div>
        )}
        {navGuard && (
          <div className="m-notice mt-3 flex flex-wrap items-center gap-2 p-3" role="alertdialog" aria-label="Unsaved changes">
            <span className="text-sm">You have unsaved changes. Save before opening {displayDate(navGuard)}?</span>
            <Button onClick={async () => { await saveNow(); setNavGuard(null); selectDate(navGuard); }}>Save and continue</Button>
            <Button className="bg-lavender text-ink" onClick={() => { setDraft(emptyDraft); lastSaved.current = JSON.stringify(emptyDraft); setNavGuard(null); selectDate(navGuard!); }}>Discard and continue</Button>
            <Button className="bg-lavender text-ink" onClick={() => setNavGuard(null)}>Stay</Button>
          </div>
        )}
        {duplicateCopy && (
          <div className="m-glass fixed inset-0 z-50 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label="Edit duplicate before saving">
            <div className="m-card w-full max-w-2xl p-6">
              <h3 className="m-title mb-3">Edit copy before saving</h3>
              <p className="mb-3 text-xs text-muted">Target date: {displayDate(duplicateCopy.date)}</p>
              <textarea
                aria-label="Duplicate entry content"
                className="m-writing-surface h-48 w-full p-4"
                value={duplicateCopy.content}
                onChange={(event) => setDuplicateCopy({ ...duplicateCopy, content: event.target.value })}
              />
              <div className="mt-4 flex gap-2">
                <Button onClick={() => void confirmDuplicateCopy()}>Save duplicate</Button>
                <Button className="bg-lavender text-ink" onClick={() => setDuplicateCopy(null)}>Cancel</Button>
              </div>
            </div>
          </div>
        )}
        {focusMode && (
          <div className="m-glass fixed inset-0 z-50 flex flex-col items-center justify-center p-6" role="dialog" aria-modal="true" aria-label="Focus writing mode">
            <div className="m-card w-full max-w-4xl p-6">
              <RichTextEditor
                value={draft.content}
                onChange={(content) => setDraft((current) => ({ ...current, content }))}
                label="Diary entry (focus mode)"
              />
              <Button className="mt-4" onClick={() => setFocusMode(false)}>Done (Esc)</Button>
            </div>
          </div>
        )}
        {source && <EntryAttachments source={source} date={selectedDate} disabled={conflictHere} />}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={handleDuplicateClick} className="bg-lavender text-ink" disabled={isDuplicating}>
            {duplicateDate === '' ? 'Duplicate Entry' : 'Save Duplicate'}
          </Button>
          {duplicateDate !== '' && (
            <>
              <label className="text-xs text-muted" htmlFor="duplicate-date">Target date</label>
              <input
                id="duplicate-date"
                aria-label="Duplicate entry target date"
                className="rounded-xl border px-3 py-2 text-sm"
                value={duplicateDate}
                onChange={(event) => setDuplicateDate(event.target.value)}
                disabled={isDuplicating}
              />
              <Button className="bg-brand text-ink" onClick={() => setDuplicateDate('')} disabled={isDuplicating}>Cancel</Button>
            </>
          )}
        </div>
      </section>
      </>
      )}
    </div>
  );
}
