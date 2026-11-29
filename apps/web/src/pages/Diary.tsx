import { FORMAT_VERSION } from '@memoirly/crypto';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseISO } from 'date-fns';
import { CalendarDays, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { ApiError, api, put } from '../lib/api.js';
import { decryptString, encryptString } from '../lib/crypto-client.js';
import { dateKey, displayDate, monthLabel } from '../lib/date.js';
import { clearWrite, pendingWrites, queueWrite } from '../lib/outbox.js';
import { useSession } from '../lib/session.js';

interface Entry {
  date: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  version: number;
  updatedAt: string;
}

const emptyDraft = { content: '', food: '' };

export default function Diary() {
  const queryClient = useQueryClient();
  const keys = useSession((state) => state.keys);
  const username = useSession((state) => state.username);
  const selectedDate = useSession((state) => state.selectedDate);
  const selectDate = useSession((state) => state.selectDate);

  const [draft, setDraft] = useState(emptyDraft);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [viewMonth, setViewMonth] = useState(() => parseISO(selectedDate));
  const lastSaved = useRef<string>('');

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

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!keys || entryQuery.isLoading) return;
      const entry = entryQuery.data;
      if (!entry) {
        if (!cancelled) {
          setDraft(emptyDraft);
          setVersion(0);
          lastSaved.current = JSON.stringify(emptyDraft);
          setLoaded(true);
        }
        return;
      }
      try {
        const content = await decryptString(keys.content, entry.contentCt);
        const food = entry.foodCt ? await decryptString(keys.food, entry.foodCt) : '';
        if (!cancelled) {
          setDraft({ content, food });
          setVersion(entry.version);
          lastSaved.current = JSON.stringify({ content, food });
          setLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setNotice('This entry could not be decrypted with the current key.');
          setLoaded(true);
        }
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [keys, entryQuery.data, entryQuery.isLoading]);

  const saveNow = useCallback(async () => {
    if (!keys) return;
    const serialized = JSON.stringify(draft);
    if (serialized === lastSaved.current) return;

    const payload = {
      contentCt: await encryptString(keys.content, draft.content),
      foodCt: draft.food ? await encryptString(keys.food, draft.food) : null,
      formatVersion: FORMAT_VERSION,
    };
    try {
      const { data } = await put<Entry>(
        `/entries/${selectedDate}`,
        payload,
        version > 0 ? `"${version}"` : undefined,
      );
      setVersion(data.version);
      lastSaved.current = serialized;
      setNotice('');
      queryClient.setQueryData(['entry', selectedDate, username], data);
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    } catch (error) {
      await queueWrite({ date: selectedDate, ...payload, version: version || undefined });
      const existing = queryClient.getQueryData<{ dates: string[] }>(['dates']);
      if (existing && !existing.dates.includes(selectedDate)) {
        queryClient.setQueryData(['dates'], { dates: [...existing.dates, selectedDate] });
      }
      setNotice(error instanceof ApiError && error.status === 409
        ? 'Conflict detected — your version was kept locally.'
        : 'Saved offline. It will sync when you reconnect.');
    }
  }, [keys, draft, selectedDate, version, queryClient, username]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => void saveNow(), 800);
    return () => clearTimeout(timer);
  }, [draft, loaded, saveNow]);

  useEffect(() => {
    const flush = async () => {
      if (!navigator.onLine) return;
      for (const write of await pendingWrites()) {
        try {
          const { data } = await put<Entry>(
            `/entries/${write.date}`,
            {
              contentCt: write.contentCt,
              foodCt: write.foodCt,
              formatVersion: write.formatVersion,
            },
            write.version ? `"${write.version}"` : undefined,
          );
          queryClient.setQueryData(['entry', write.date, username], data);
          await clearWrite(write.date);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) setNotice('Conflict detected on a pending entry.');
          break;
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    };
    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [queryClient, username]);

  const remove = useMutation({
    mutationFn: () => api(`/entries/${selectedDate}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDraft(emptyDraft);
      setVersion(0);
      lastSaved.current = JSON.stringify(emptyDraft);
      void queryClient.invalidateQueries({ queryKey: ['entry', selectedDate, username] });
      void queryClient.invalidateQueries({ queryKey: ['dates'] });
    },
  });

  const writtenDays = (datesQuery.data?.dates ?? []).map((date) => parseISO(date));
  const status = queryClient.getQueryData<{ dates: string[] }>(['dates'])?.dates ?? [];

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[380px_1fr]">
      <section className="rounded-3xl border border-black/5 bg-white p-6 shadow-[0_12px_40px_rgba(38,37,42,0.05)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <CalendarDays size={20} className="text-brand" />
            {monthLabel(viewMonth.getFullYear(), viewMonth.getMonth())}
          </h2>
        </div>
        <DayPicker
          mode="single"
          selected={parseISO(selectedDate)}
          month={viewMonth}
          onMonthChange={setViewMonth}
          onSelect={(date) => {
            if (!date) return;
            void saveNow().then(() => selectDate(dateKey(date)));
          }}
          modifiers={{ written: writtenDays }}
          modifiersClassNames={{ written: 'bg-lavender text-brand font-medium' }}
          classNames={{
            months: 'flex',
            month: 'w-full',
            caption: 'hidden',
            weekdays: 'grid grid-cols-7 text-xs text-muted',
            weekday: 'py-2 text-center',
            month_grid: 'grid grid-cols-7 gap-1',
            day: 'h-10 rounded-xl text-center hover:bg-brand/10',
            selected: 'bg-brand text-white',
            today: 'ring-2 ring-brand/40',
            outside: 'opacity-30',
          }}
        />
        <p className="mt-4 text-center text-xs text-muted">Lavender = written · outline = empty</p>
        {datesQuery.isError && <p className="mt-2 text-sm text-red-600">Could not load the calendar.</p>}
      </section>

      <section className="rounded-3xl border border-black/5 bg-white p-6 shadow-[0_12px_40px_rgba(38,37,42,0.05)]">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-brand">{displayDate(selectedDate)}</h2>
          <button
            type="button"
            onClick={() => remove.mutate()}
            className="rounded-xl p-2 text-muted hover:bg-red-50 hover:text-red-600"
            aria-label="Delete entry"
            title={status.includes(selectedDate) ? 'Delete entry' : 'No entry yet'}
          >
            <Trash2 size={20} />
          </button>
        </div>
        <input
          aria-label="Food log"
          className="mb-4 w-full rounded-xl border border-black/5 px-4 py-3 outline-none focus:border-brand"
          placeholder="What did you eat today?"
          value={draft.food}
          onChange={(event) => setDraft((current) => ({ ...current, food: event.target.value }))}
        />
        <textarea
          aria-label="Diary entry"
          className="h-[46vh] w-full resize-none rounded-xl border border-black/5 p-4 outline-none focus:border-brand"
          placeholder="Capture a thought, preserve a memory…"
          value={draft.content}
          onChange={(event) => setDraft((current) => ({ ...current, content: event.target.value }))}
        />
        <p className="mt-2 text-sm text-muted">
          {notice || (loaded ? 'Autosaves 0.8s after you stop typing.' : 'Decrypting…')}
        </p>
      </section>
    </div>
  );
}
