import {
  MOOD_KIND, HABIT_KIND, MEAL_KIND, SLEEP_KIND, GOAL_KIND, GRATITUDE_KIND,
  DREAM_KIND, EXPENSE_KIND, TASK_KIND, TIMELINE_KIND, MILESTONE_KIND,
} from '@memoirly/vault';
import type { DataSource } from './data-source.js';

/** Narrow source contract shared by local and server trackers. */
export type TrackerSource = Pick<DataSource,
  'listTrackerValues' | 'updateTrackerRecord' | 'deleteTrackerRecord' |
  'moveTrackerToTrash' | 'restoreTrackerFromTrash' |
  'createMood' | 'createHabit' | 'createMeal' | 'createSleep' | 'createGoal' |
  'createGratitude' | 'createDream' | 'createExpense' | 'createTask' |
  'createMilestone' | 'createTimeline'>;

export type FieldType = 'text' | 'date' | 'number' | 'time' | 'checkbox' | 'textarea';
export interface FieldDef { key: string; label: string; type: FieldType; required?: boolean; placeholder?: string; }
export type TrackerValue = { date?: string; createdAt?: string } & Record<string, unknown>;

export interface TrackerConfig {
  id: string;
  label: string;
  kind: string;
  fields: FieldDef[];
  create(source: TrackerSource, form: Record<string, unknown>): Promise<void>;
  fromForm(form: Record<string, unknown>): TrackerValue;
  toForm(value: TrackerValue): Record<string, unknown>;
  title(value: TrackerValue): string;
  stat(values: TrackerValue[]): string;
}

const today = () => new Date().toISOString().slice(0, 10);
const str = (v: unknown) => (v == null ? '' : String(v));
const num = (v: unknown) => (v == null || v === '' ? undefined : Number(v));
const bool = (v: unknown) => Boolean(v);

export const TRACKERS: TrackerConfig[] = [
  {
    id: 'mood', label: 'Mood', kind: MOOD_KIND,
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'mood', label: 'Mood', type: 'text', required: true },
      { key: 'intensity', label: 'Intensity', type: 'number' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
    create: (s, f) => s.createMood(str(f.date) || today(), str(f.mood), num(f.intensity), str(f.notes) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: str(f.date) || today(), mood: str(f.mood), intensity: num(f.intensity), notes: str(f.notes) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ date: str(v.date), mood: str(v.mood), intensity: v.intensity, notes: str(v.notes) }),
    title: (v) => `${str(v.mood) || 'Mood'} · ${str(v.date)}`,
    stat: (v) => `${v.length} mood entries`,
  },
  {
    id: 'habit', label: 'Habit', kind: HABIT_KIND,
    fields: [
      { key: 'name', label: 'Habit', type: 'text', required: true },
      { key: 'recurrence', label: 'Recurrence', type: 'text' },
      { key: 'completed', label: 'Completed', type: 'checkbox' },
    ],
    create: (s, f) => s.createHabit(today(), str(f.name), str(f.recurrence) || undefined, bool(f.completed)).then(() => undefined),
    fromForm: (f) => ({ date: today(), name: str(f.name), recurrence: str(f.recurrence) || undefined, completed: bool(f.completed), createdAt: new Date().toISOString() }),
    toForm: (v) => ({ name: str(v.name), recurrence: str(v.recurrence), completed: bool(v.completed) }),
    title: (v) => `${str(v.name) || 'Habit'}${v.completed ? ' ✓' : ''}`,
    stat: (v) => `${v.filter((x) => x.completed).length} / ${v.length} completed`,
  },
  {
    id: 'food', label: 'Food', kind: MEAL_KIND,
    fields: [
      { key: 'name', label: 'Meal', type: 'text', required: true },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'timeOfDay', label: 'Time of day', type: 'text' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
    create: (s, f) => s.createMeal(today(), str(f.name), str(f.category) || undefined, str(f.timeOfDay) || undefined, str(f.notes) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: today(), name: str(f.name), category: str(f.category) || undefined, timeOfDay: str(f.timeOfDay) || undefined, notes: str(f.notes) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ name: str(v.name), category: str(v.category), timeOfDay: str(v.timeOfDay), notes: str(v.notes) }),
    title: (v) => str(v.name) || 'Meal',
    stat: (v) => `${v.length} meals logged`,
  },
  {
    id: 'sleep', label: 'Sleep', kind: SLEEP_KIND,
    fields: [
      { key: 'bedtime', label: 'Bedtime', type: 'time', required: true },
      { key: 'wakeTime', label: 'Wake time', type: 'time', required: true },
      { key: 'durationMinutes', label: 'Duration (min)', type: 'number', required: true },
      { key: 'quality', label: 'Quality', type: 'text' },
    ],
    create: (s, f) => s.createSleep(today(), str(f.bedtime), str(f.wakeTime), Number(f.durationMinutes), str(f.quality) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: today(), bedtime: str(f.bedtime), wakeTime: str(f.wakeTime), durationMinutes: Number(f.durationMinutes), quality: str(f.quality) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ bedtime: str(v.bedtime), wakeTime: str(v.wakeTime), durationMinutes: v.durationMinutes, quality: str(v.quality) }),
    title: (v) => `${str(v.bedtime)}–${str(v.wakeTime)} (${Number(v.durationMinutes) || 0}m)`,
    stat: (v) => v.length ? `${Math.round(v.reduce((a, x) => a + Number(x.durationMinutes || 0), 0) / v.length)} min avg` : '0 min avg',
  },
  {
    id: 'goal', label: 'Goal', kind: GOAL_KIND,
    fields: [
      { key: 'target', label: 'Target', type: 'text', required: true },
      { key: 'deadline', label: 'Deadline', type: 'date', required: true },
      { key: 'progress', label: 'Progress (%)', type: 'number' },
      { key: 'milestones', label: 'Milestones (comma separated)', type: 'text' },
    ],
    create: (s, f) => s.createGoal(today(), str(f.target), str(f.deadline), num(f.progress), splitList(f.milestones)).then(() => undefined),
    fromForm: (f) => ({ date: today(), target: str(f.target), deadline: str(f.deadline), progress: num(f.progress), milestones: splitList(f.milestones), createdAt: new Date().toISOString() }),
    toForm: (v) => ({ target: str(v.target), deadline: str(v.deadline), progress: v.progress, milestones: Array.isArray(v.milestones) ? v.milestones.join(', ') : '' }),
    title: (v) => `${str(v.target) || 'Goal'} (${Number(v.progress) || 0}%)`,
    stat: (v) => `${v.filter((x) => Number(x.progress) >= 100).length} completed`,
  },
  {
    id: 'gratitude', label: 'Gratitude', kind: GRATITUDE_KIND,
    fields: [{ key: 'text', label: 'I am grateful for', type: 'textarea', required: true }],
    create: (s, f) => s.createGratitude(today(), str(f.text)).then(() => undefined),
    fromForm: (f) => ({ date: today(), text: str(f.text), createdAt: new Date().toISOString() }),
    toForm: (v) => ({ text: str(v.text) }),
    title: (v) => str(v.text).slice(0, 60) || 'Gratitude',
    stat: (v) => `${v.length} gratitude entries`,
  },
  {
    id: 'dream', label: 'Dream', kind: DREAM_KIND,
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'recall', label: 'Recall', type: 'textarea' },
      { key: 'fragments', label: 'Fragments', type: 'textarea' },
      { key: 'lucid', label: 'Lucid', type: 'checkbox' },
    ],
    create: (s, f) => s.createDream(str(f.date) || today(), str(f.recall) || undefined, str(f.fragments) || undefined, bool(f.lucid)).then(() => undefined),
    fromForm: (f) => ({ date: str(f.date) || today(), recall: str(f.recall) || undefined, fragments: str(f.fragments) || undefined, lucid: bool(f.lucid), createdAt: new Date().toISOString() }),
    toForm: (v) => ({ date: str(v.date), recall: str(v.recall), fragments: str(v.fragments), lucid: bool(v.lucid) }),
    title: (v) => `${str(v.recall).slice(0, 50) || 'Dream'}${v.lucid ? ' (lucid)' : ''}`,
    stat: (v) => `${v.filter((x) => x.lucid).length} lucid of ${v.length}`,
  },
  {
    id: 'expense', label: 'Expense', kind: EXPENSE_KIND,
    fields: [
      { key: 'amount', label: 'Amount', type: 'number', required: true },
      { key: 'currency', label: 'Currency', type: 'text', required: true },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'vendor', label: 'Vendor', type: 'text' },
    ],
    create: (s, f) => s.createExpense(today(), Number(f.amount), str(f.currency), str(f.category) || undefined, str(f.vendor) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: today(), amount: Number(f.amount), currency: str(f.currency), category: str(f.category) || undefined, vendor: str(f.vendor) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ amount: v.amount, currency: str(v.currency), category: str(v.category), vendor: str(v.vendor) }),
    title: (v) => `${Number(v.amount) || 0} ${str(v.currency)} · ${str(v.category) || 'expense'}`,
    stat: (v) => {
      const byCurrency = new Map<string, number>();
      for (const row of v) {
        const currency = str(row.currency) || '—';
        byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + Number(row.amount || 0));
      }
      const parts = [...byCurrency].map(([currency, total]) => `${total.toFixed(2)} ${currency}`);
      return parts.length ? `${parts.join(' · ')} total` : '0 total';
    },
  },
  {
    id: 'task', label: 'Daily Tasks', kind: TASK_KIND,
    fields: [
      { key: 'priority', label: 'Priority', type: 'text' },
      { key: 'deadline', label: 'Deadline', type: 'date' },
      { key: 'completed', label: 'Completed', type: 'checkbox' },
      { key: 'recurrence', label: 'Recurrence', type: 'text' },
    ],
    create: (s, f) => s.createTask(today(), str(f.priority) || undefined, bool(f.completed), str(f.deadline) || undefined, str(f.recurrence) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: today(), priority: str(f.priority) || undefined, completed: bool(f.completed), deadline: str(f.deadline) || undefined, recurrence: str(f.recurrence) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ priority: str(v.priority), deadline: str(v.deadline), completed: bool(v.completed), recurrence: str(v.recurrence) }),
    title: (v) => `${str(v.priority) || 'Task'}${v.completed ? ' ✓' : ''}`,
    stat: (v) => `${v.filter((x) => x.completed).length} / ${v.length} done`,
  },
  {
    id: 'timeline', label: 'Life Timeline', kind: TIMELINE_KIND,
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'event', label: 'Event', type: 'text', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    create: (s, f) => s.createTimeline(str(f.date) || today(), str(f.event), str(f.description) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: str(f.date) || today(), event: str(f.event), description: str(f.description) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ date: str(v.date), event: str(v.event), description: str(v.description) }),
    title: (v) => `${str(v.event) || 'Event'} · ${str(v.date)}`,
    stat: (v) => `${v.length} events`,
  },
  {
    id: 'achievement', label: 'Achievements', kind: MILESTONE_KIND,
    fields: [
      { key: 'title', label: 'Achievement', type: 'text', required: true },
      { key: 'achieved', label: 'Achieved', type: 'checkbox' },
      { key: 'achievedAt', label: 'Achieved on', type: 'date' },
    ],
    create: (s, f) => s.createMilestone(today(), str(f.title), bool(f.achieved), str(f.achievedAt) || undefined).then(() => undefined),
    fromForm: (f) => ({ date: today(), title: str(f.title), achieved: bool(f.achieved), achievedAt: str(f.achievedAt) || undefined, createdAt: new Date().toISOString() }),
    toForm: (v) => ({ title: str(v.title), achieved: bool(v.achieved), achievedAt: str(v.achievedAt) }),
    title: (v) => `${str(v.title) || 'Achievement'}${v.achieved ? ' ✓' : ''}`,
    stat: (v) => `${v.filter((x) => x.achieved).length} achieved of ${v.length}`,
  },
];

function splitList(v: unknown): string[] | undefined {
  if (Array.isArray(v)) return v.map(String);
  const s = str(v).trim();
  return s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
}
