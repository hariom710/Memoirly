import type { Entry } from '@memoirly/vault';
import type { JournalRecord } from './journal-source.js';
import { wordCount, localDateKey, computeStreaks } from './analytics.js';
import { filterPrivateProfiles } from './profile.js';

/** Shared, offline dashboard analytics. No external services; pure client-side calculations. */

export interface DashboardData {
  entries: JournalRecord[];
  moods: Array<{ date?: string; mood?: string }>;
  habits: Array<{ date?: string; completed?: boolean }>;
  meals: Array<{ date?: string; category?: string }>;
  sleeps: Array<{ date?: string; durationMinutes?: number; quality?: string }>;
  goals: Array<{ date?: string; target?: string; deadline?: string; progress?: number }>;
  gratitudes: Array<{ date?: string; text?: string }>;
  dreams: Array<{ date?: string; lucid?: boolean }>;
  expenses: Array<{ date?: string; amount?: number; currency?: string; category?: string }>;
  tasks: Array<{ date?: string; completed?: boolean; deadline?: string }>;
  timelines: Array<{ date?: string; event?: string; description?: string }>;
  milestones: Array<{ date?: string; title?: string; achieved?: boolean; achievedAt?: string }>;
  capsules: Entry[];
  collections: Entry[];
  imageAttachmentIds: Set<string>;
}

export type RangeKey = '7d' | '30d' | '90d' | 'year' | 'all' | 'custom';
export interface DateRange { key: RangeKey; from?: string; to?: string }

export function rangeBounds(range: DateRange, today: string): { from: string; to: string } {
  if (range.key === 'custom') return { from: range.from ?? '0000-01-01', to: range.to ?? today };
  if (range.key === 'all') return { from: '0000-01-01', to: '9999-12-31' };
  if (range.key === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  const days = range.key === '7d' ? 7 : range.key === '30d' ? 30 : 90;
  const start = new Date(`${today}T00:00:00`);
  start.setDate(start.getDate() - (days - 1));
  return { from: localDateKey(start), to: today };
}

const inRange = (date: string | undefined, bounds: { from: string; to: string }): boolean => {
  const key = date ? localDateKey(date) : '';
  return !!key && key >= bounds.from && key <= bounds.to;
};

export function computeDashboard(data: DashboardData, range: DateRange, today: string) {
  const bounds = rangeBounds(range, today);
  const entries = data.entries.filter((e) => e.kind !== 'timecapsule' && e.kind !== 'collection' && inRange(e.date, bounds));
  const dates = entries.map((e) => e.date!);
  const streaks = computeStreaks(dates);

  // calendar heatmap + distributions
  const heatmap: Record<string, number> = {};
  const monthCounts: Record<string, number> = {};
  const weekdayCounts: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const categories: Record<string, number> = {};
  const journalMoods: Record<string, number> = {};
  let words = 0;
  let favourites = 0;
  let pinned = 0;
  let photoMemories = 0;
  for (const e of entries) {
    const key = localDateKey(e.date!);
    heatmap[key] = (heatmap[key] ?? 0) + 1;
    const month = key.slice(0, 7);
    monthCounts[month] = (monthCounts[month] ?? 0) + 1;
    const wd = new Date(`${key}T00:00:00`).toLocaleDateString('en', { weekday: 'short' });
    weekdayCounts[wd] = (weekdayCounts[wd] ?? 0) + 1;
    words += wordCount(e.content);
    if (e.favourite) favourites++;
    if (e.pinned) pinned++;
    if ((e.attachments ?? []).some((id) => data.imageAttachmentIds.has(id))) photoMemories++;
    (e.tags ?? []).forEach((t) => { tags[t] = (tags[t] ?? 0) + 1; });
    if (e.category) categories[e.category] = (categories[e.category] ?? 0) + 1;
    if (e.mood) journalMoods[e.mood] = (journalMoods[e.mood] ?? 0) + 1;
  }
  const mostActiveMonth = Object.entries(monthCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const mostActiveDay = Object.entries(weekdayCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // period counts
  const dayKey = today;
  const weekStart = (() => { const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() - 6); return localDateKey(d); })();
  const monthStart = `${today.slice(0, 7)}-01`;
  const ordinary = data.entries.filter((e) => e.kind !== 'timecapsule' && e.kind !== 'collection');
  const entriesThisWeek = ordinary.filter((e) => { const k = e.date ? localDateKey(e.date) : ''; return k >= weekStart && k <= dayKey; }).length;
  const entriesThisMonth = ordinary.filter((e) => { const k = e.date ? localDateKey(e.date) : ''; return k >= monthStart && k <= dayKey; }).length;

  // trackers (ranged)
  const r = <T extends { date?: string }>(list: T[]) => list.filter((x) => inRange(x.date, bounds));
  const moods = r(data.moods);
  const habits = r(data.habits);
  const sleeps = r(data.sleeps);
  const goals = r(data.goals);
  const gratitudes = r(data.gratitudes);
  const dreams = r(data.dreams);
  const expenses = r(data.expenses);
  const tasks = r(data.tasks);
  const timelines = r(data.timelines);
  const milestones = r(data.milestones);

  const moodDistribution: Record<string, number> = {};
  moods.forEach((m) => { if (m.mood) moodDistribution[m.mood] = (moodDistribution[m.mood] ?? 0) + 1; });
  const habitCompleted = habits.filter((h) => h.completed).length;
  const avgSleep = sleeps.length ? Math.round(sleeps.reduce((s, x) => s + (x.durationMinutes ?? 0), 0) / sleeps.length) : null;
  const goalsCompleted = goals.filter((g) => (g.progress ?? 0) >= 100).length;
  const goalsActive = goals.filter((g) => (g.progress ?? 0) < 100).length;
  // Expenses: never combine currencies
  const expenseByCurrency: Record<string, number> = {};
  expenses.forEach((e) => { if (e.currency) expenseByCurrency[e.currency] = (expenseByCurrency[e.currency] ?? 0) + (e.amount ?? 0); });
  const tasksCompleted = tasks.filter((t) => t.completed).length;
  const tasksPending = tasks.filter((t) => !t.completed).length;
  const tasksOverdue = tasks.filter((t) => !t.completed && t.deadline && t.deadline < today).length;
  const achievements = milestones.filter((m) => m.achieved).length;
  const upcomingCapsules = data.capsules.filter((c) => !c.openedAt && c.openingDate && c.openingDate > today).length;
  const todayMD = today.slice(5);
  const onThisDay = data.entries.filter((e) => e.date && e.date.slice(5) === todayMD && e.date.slice(0, 4) !== today.slice(0, 4)).length;

  return {
    bounds, totalEntries: entries.length, totalWords: words,
    longestStreak: streaks.longest, currentStreak: streaks.current,
    entriesThisWeek, entriesThisMonth, mostActiveMonth, mostActiveDay,
    heatmap, monthCounts, weekdayCounts, tags, categories, journalMoods,
    favourites, pinned, photoMemories, avgEntryLength: entries.length ? Math.round(words / entries.length) : 0,
    moodDistribution, habitCompleted, habitTotal: habits.length,
    avgSleep, goalsCompleted, goalsActive, gratitudeCount: gratitudes.length,
    lucidDreams: dreams.filter((d) => d.lucid).length, expenseByCurrency,
    tasksCompleted, tasksPending, tasksOverdue, achievements,
    upcomingCapsules, onThisDay,
    recentEntries: [...entries].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 5),
    recentGratitudes: [...gratitudes].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 3),
    recentAchievements: [...milestones].filter((m) => m.achieved).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 3),
    recentEvents: [...timelines].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 3),
    mealCategories: Object.entries(r(data.meals).reduce<Record<string, number>>((a, m) => { if (m.category) a[m.category] = (a[m.category] ?? 0) + 1; return a; }, {})),
  };
}

export type DashboardStats = ReturnType<typeof computeDashboard>;

export interface DashboardSource {
  listEntries(): Promise<JournalRecord[]>;
  listTrackerValues<T>(kind: string): Promise<Array<{ id: string; value: T }>>;
  listTimeCapsules(): Promise<Entry[]>;
  listCollections(): Promise<Entry[]>;
  listAttachments(): Promise<Array<{ id: string; value: { mimeType?: string } }>>;
}

export async function loadDashboard(source: DashboardSource): Promise<DashboardData> {
  const kinds = {
    moods: 'mood', habits: 'habit', meals: 'meal', sleeps: 'sleep', goals: 'goal',
    gratitudes: 'gratitude', dreams: 'dream', expenses: 'expense', tasks: 'task',
    timelines: 'timeline', milestones: 'milestone',
  };
  const [entries, ...lists] = await Promise.all([
    source.listEntries(),
    ...Object.values(kinds).map((kind) => source.listTrackerValues<Record<string, unknown>>(kind).catch(() => [])),
    source.listTimeCapsules().catch(() => []),
    source.listCollections().catch(() => []),
    source.listAttachments().catch(() => []),
  ]);
  const ordinaryEntries = filterPrivateProfiles(entries);
  const l = lists as unknown as Array<Array<{ id: string; value: Record<string, unknown> }>>;
  const [moods, habits, meals, sleeps, goals, gratitudes, dreams, expenses, tasks, timelines, milestones, capsules, collections, attachments] = l;
  const pick = <T,>(rows: Array<{ id: string; value: Record<string, unknown> }> | undefined) => (rows ?? []).map((r) => r.value as unknown as T);
  return {
    entries: ordinaryEntries,
    moods: pick(moods), habits: pick(habits), meals: pick(meals), sleeps: pick(sleeps),
    goals: pick(goals), gratitudes: pick(gratitudes), dreams: pick(dreams),
    expenses: pick(expenses), tasks: pick(tasks), timelines: pick(timelines), milestones: pick(milestones),
    capsules: (capsules as unknown as Entry[]) ?? [], collections: (collections as unknown as Entry[]) ?? [],
    imageAttachmentIds: new Set((attachments ?? []).filter((a) => String(a.value.mimeType ?? '').startsWith('image/')).map((a) => a.id)),
  };
}

