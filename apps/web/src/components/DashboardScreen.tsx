import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Card, ErrorText, Input, Label } from './ui.js';
import { todayKey } from '../lib/date.js';
import { watchLockEvents } from '../lib/lock-events.js';
import { getProfileName, subscribeProfileName } from '../lib/profile-cache.js';
import { useSyncExternalStore } from 'react';
import { computeDashboard, loadDashboard, type DashboardData, type DashboardSource, type DateRange, type RangeKey } from '../lib/dashboard-analytics.js';

const WIDGETS = [
  'overview', 'journal', 'habits', 'sleep', 'goals', 'mood', 'tasks', 'gratitude',
  'achievements', 'capsules', 'onThisDay', 'expenses', 'meals', 'dreams', 'timeline',
] as const;
type Widget = typeof WIDGETS[number];
const DEFAULT_WIDGETS: Widget[] = [...WIDGETS];
const PREFS_KEY = 'memoirly-dashboard-prefs';

interface Prefs { widgets: Widget[]; compact: boolean; range: RangeKey }

function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Prefs;
      if (Array.isArray(parsed.widgets)) return { ...parsed, range: parsed.range ?? '30d' };
    }
  } catch { /* ignore */ }
  return { widgets: DEFAULT_WIDGETS, compact: false, range: '30d' };
}

/** One shared dashboard for local + server modes. All maths run on the client. */
export function DashboardScreen({ source, isLocal: _isLocal = false, onNavigate }: { source: DashboardSource; isLocal?: boolean; onNavigate?: (target: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const profileName = useSyncExternalStore(subscribeProfileName, getProfileName, () => '');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState(todayKey());
  const [retry, setRetry] = useState(0);
  const alive = useRef(true);
  const today = todayKey();

  useEffect(() => () => { alive.current = false; }, []);

  const load = useCallback(() => {
    setStatus('loading'); setError('');
    loadDashboard(source)
      .then((loaded) => { if (alive.current) { setData(loaded); setStatus('ready'); } })
      .catch((e) => { if (alive.current) { setError(String(e)); setStatus('error'); } });
  }, [source, retry]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => watchLockEvents(() => {
    setData(null); setStatus('loading'); setError('');
  }), []);

  const savePrefs = (next: Prefs) => { setPrefs(next); localStorage.setItem(PREFS_KEY, JSON.stringify(next)); };
  const range: DateRange = { key: prefs.range, from: customFrom || undefined, to: customTo };
  const stats = useMemo(() => (data ? computeDashboard(data, range, today) : null), [data, range, today]);

  const toggleWidget = (w: Widget) => savePrefs({ ...prefs, widgets: prefs.widgets.includes(w) ? prefs.widgets.filter((x) => x !== w) : [...prefs.widgets, w] });
  const move = (w: Widget, dir: -1 | 1) => {
    const list = [...prefs.widgets];
    const i = list.indexOf(w);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    savePrefs({ ...prefs, widgets: list });
  };

  const card = (key: string, title: string, value: ReactNode, to?: string) => (
    <div key={key} data-testid={`widget-${key}`} className={key === 'overview' ? 'md:col-span-2' : ''}>
      <Card className={`p-5 h-full ${key === 'overview' ? 'bg-gradient-to-br from-lavender to-surface' : ''}`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-muted">{title}</h3>
          {to && <button onClick={() => onNavigate?.(to)} className="text-xs text-brand hover:underline">Open →</button>}
        </div>
        <div className={prefs.compact ? 'text-lg font-semibold' : key === 'overview' ? 'm-title' : 'text-2xl font-semibold'}>{value}</div>
      </Card>
    </div>
  );

  const grids = (key: string, title: string, entries: Array<[string, number]>, to?: string) => card(key, title,
    entries.length === 0 ? <span className="text-sm text-muted">No data in this period.</span> : (
      <ul data-testid={`${key}-breakdown`}>{entries.slice(0, 8).map(([name, n]) => <li key={name} className="flex justify-between text-sm"><span className="flex items-center gap-2">{key.includes('mood') && <span className="m-mood-dot" data-mood={name.trim().toLowerCase()} aria-hidden="true" />}{name}</span><span className="tabular-nums">{n}</span></li>)}</ul>
    ), to);

  return (
    <div className="space-y-6 m-enter" data-testid="dashboard-screen">
      <header className="pt-2">
        <p className="text-sm font-medium text-muted">{new Date(`${today}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        <h1 className="m-editorial mt-1">Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}{profileName ? `, ${profileName}` : ''}.</h1>
        <p className="mt-2 max-w-2xl text-base text-muted">A quiet place for everything you've written, felt and become.</p>
      </header>
      <p className="rounded-xl bg-lavender p-3 text-xs text-ink">
        All analytics are computed on this device from encrypted records. No statistics or content are sent to any service.
      </p>

      <Card className="p-5">
        <h2 className="m-title mb-3">Dashboard preferences</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div><Label htmlFor="dash-range">Date range</Label>
            <select id="dash-range" value={prefs.range} onChange={(e) => savePrefs({ ...prefs, range: e.target.value as RangeKey })} className="rounded-xl border border-black/5 px-3 py-2">
              <option value="7d">Last 7 days</option><option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option><option value="year">Current year</option>
              <option value="all">All time</option><option value="custom">Custom</option>
            </select></div>
          {prefs.range === 'custom' && <>
            <div><Label htmlFor="dash-from">From</Label><Input id="dash-from" type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} /></div>
            <div><Label htmlFor="dash-to">To</Label><Input id="dash-to" type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} /></div>
          </>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={prefs.compact} onChange={(e) => savePrefs({ ...prefs, compact: e.target.checked })} aria-label="Compact layout" /> Compact</label>
          <Button onClick={() => savePrefs({ widgets: DEFAULT_WIDGETS, compact: false, range: '30d' })}>Reset layout</Button>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted">Widgets (show/hide, move with keyboard)</summary>
          <ul className="mt-2 space-y-1">{WIDGETS.map((w) => (
            <li key={w} className="flex flex-wrap items-center gap-2 text-sm">
              <label><input type="checkbox" aria-label={`Widget ${w}`} checked={prefs.widgets.includes(w)} onChange={() => toggleWidget(w)} /> {w}</label>
              <span className="ml-auto flex gap-2">
                <Button aria-label={`Move ${w} up`} onClick={() => move(w, -1)}>↑</Button>
                <Button aria-label={`Move ${w} down`} onClick={() => move(w, 1)}>↓</Button>
              </span>
            </li>
          ))}</ul>
        </details>
      </Card>

      {status === 'loading' && <p role="status" className="text-sm text-muted">Loading dashboard…</p>}
      {status === 'error' && <div><ErrorText>{error}</ErrorText><Button onClick={() => setRetry((n) => n + 1)}>Retry</Button></div>}
      {status === 'ready' && stats && data && (
        <>
          {stats.totalEntries === 0 && <p className="text-sm text-muted">No journal entries in this period. Other modules may still have data.</p>}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {prefs.widgets.includes('overview') && <>
              {card('overview', `Today · ${today}`, <span className="text-base">{new Date(`${today}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>)}
              {card('entries', 'Journal entries', stats.totalEntries, '/journal')}
              {card('words', 'Words written', stats.totalWords, '/journal')}
              {card('streak', 'Current streak', `${stats.currentStreak} days`, '/journal')}
              {card('longest', 'Longest streak', `${stats.longestStreak} days`, '/journal')}
              {card('week', 'Entries this week', stats.entriesThisWeek, '/journal')}
              {card('month', 'Entries this month', stats.entriesThisMonth, '/journal')}
              {card('habits', 'Habit completion', `${stats.habitCompleted} / ${stats.habitTotal}`, '/trackers')}
              {card('sleep', 'Avg sleep', stats.avgSleep == null ? 'Unavailable' : `${stats.avgSleep} min`, '/trackers')}
              {card('goals', 'Goals completed', stats.goalsCompleted, '/trackers')}
              {card('tasks', 'Pending tasks', stats.tasksPending, '/trackers')}
              {card('achievements', 'Achievements', stats.achievements, '/trackers')}
              {card('capsules', 'Upcoming capsules', stats.upcomingCapsules, '/capsules')}
              {card('onThisDay', 'On This Day', stats.onThisDay, '/journal')}
              {card('photos', 'Photo memories', stats.photoMemories, '/journal')}
            </>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {prefs.widgets.includes('mood') && grids('mood', 'Mood distribution', Object.entries(stats.moodDistribution), '/trackers')}
            {prefs.widgets.includes('journal') && grids('journal-moods', 'Journal mood distribution', Object.entries(stats.journalMoods), '/journal')}
            {prefs.widgets.includes('journal') && grids('tags', 'Top tags', Object.entries(stats.tags), '/journal')}
            {prefs.widgets.includes('journal') && grids('categories', 'Categories', Object.entries(stats.categories), '/journal')}
            {prefs.widgets.includes('expenses') && grids('expenses', 'Expenses by currency', Object.entries(stats.expenseByCurrency).map(([c, n]) => [`${c} ${n.toFixed(2)}`, n]), '/trackers')}
            {prefs.widgets.includes('meals') && grids('meals', 'Meal categories', stats.mealCategories, '/trackers')}
            {prefs.widgets.includes('timeline') && grids('timeline', 'Recent events', stats.recentEvents.map((e) => [e.event ?? 'Event', 1]), '/trackers')}
          </div>

          {prefs.widgets.includes('journal') && (
            <Card className="p-5">
              <h3 className="m-title mb-3">Writing activity</h3>
              <div className="grid grid-cols-7 gap-1" data-testid="heatmap">
                {Object.entries(stats.heatmap).sort(([a], [b]) => a.localeCompare(b)).slice(-70).map(([day, n]) => (
                  <span key={day} title={`${day}: ${n} entries`} aria-label={`${day}: ${n} entries`} className="aspect-square rounded-md bg-lavender text-center text-xs" style={{ opacity: Math.min(1, 0.25 + n * 0.25) }}>{n}</span>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">Most active month: {stats.mostActiveMonth ?? 'Unavailable'} · most active day: {stats.mostActiveDay ?? 'Unavailable'} · average entry: {stats.avgEntryLength} words · favourites: {stats.favourites} · pinned: {stats.pinned}</p>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {prefs.widgets.includes('gratitude') && card('gratitude', 'Gratitude entries', `${stats.gratitudeCount} recent · ${data.gratitudes.length} total`, '/trackers')}
            {prefs.widgets.includes('goals') && card('goals-active', 'Active goals', stats.goalsActive, '/trackers')}
            {prefs.widgets.includes('tasks') && card('tasks-overdue', 'Overdue tasks', stats.tasksOverdue, '/trackers')}
            {prefs.widgets.includes('dreams') && card('dreams', 'Lucid dreams', stats.lucidDreams, '/trackers')}
          </div>

          <Card className="p-5">
            <h3 className="m-title mb-3">Quick actions</h3>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => onNavigate?.("/journal")} className="rounded-xl bg-brand px-4 py-2 text-on-accent">Write in Journal</button>
              <button onClick={() => onNavigate?.("/trackers")} className="rounded-xl bg-lavender px-4 py-2">Open Trackers</button>
              <button onClick={() => onNavigate?.("/capsules")} className="rounded-xl bg-lavender px-4 py-2">Time Capsules</button>
              <button onClick={() => onNavigate?.("/collections")} className="rounded-xl bg-lavender px-4 py-2">Collections</button>
            </div>
            <p className="mt-3 text-xs text-muted">Readable dashboard report: printing creates an unencrypted copy. Keep it private.</p>
            <Button onClick={() => window.print()} className="mt-2">Print report</Button>
          </Card>
        </>
      )}
    </div>
  );
}
