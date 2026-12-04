import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from './ui';
import { Card } from './ui';
import type { JournalRecord } from '../lib/journal-source';
import { MOOD_KIND, HABIT_KIND, GOAL_KIND, GRATITUDE_KIND, MILESTONE_KIND } from '@memoirly/vault';
import type { TrackerSource } from '../lib/trackers';
import { computeAnnualWrapped, EMPTY_TRACKERS, type TrackerData, type AnnualWrappedSummary } from '../lib/analytics';
import { watchLockEvents } from '../lib/lock-events';

/** Annual Wrapped - real tracker-based annual summary; auto-loads from active DataSource. */
export function AnnualWrapped({ entries, trackers: trackersProp, source, attachmentSource, year: yearProp }: { entries: JournalRecord[]; trackers?: TrackerData; source?: TrackerSource; attachmentSource?: () => Promise<Array<{ id: string; value: { mimeType?: string } }>>; year?: number }) {
  const [year, setYear] = useState<number>(yearProp ?? new Date().getFullYear());
  const [loaded, setLoaded] = useState<TrackerData | null>(null);
  const attachmentSourceRef = useRef(attachmentSource);
  attachmentSourceRef.current = attachmentSource;

  useEffect(() => { if (yearProp != null) setYear(yearProp); }, [yearProp]);

  // Auto-load real tracker data from active DataSource
  useEffect(() => {
    if (!source) { setLoaded(null); return; }
    let active = true;
    // Same generic data-access methods for local and server trackers.
    const list = <T,>(kind: string) => source.listTrackerValues<T>(kind).catch(() => [] as Array<{ id: string; value: T }>);
    Promise.all([
      list<import('@memoirly/vault').MoodValue>(MOOD_KIND),
      list<import('@memoirly/vault').HabitValue>(HABIT_KIND),
      list<import('@memoirly/vault').GoalValue>(GOAL_KIND),
      list<import('@memoirly/vault').GratitudeValue>(GRATITUDE_KIND),
      list<import('@memoirly/vault').MilestoneValue>(MILESTONE_KIND),
    ]).then(async ([moods, habits, goals, gratitudes, milestones]) => {
      if (!active) return;
      // Photo memories: only verified image attachments qualify.
      const imageAttachmentIds = new Set<string>();
      if (attachmentSourceRef.current) {
        const attachments = await attachmentSourceRef.current().catch(() => []);
        attachments.filter((a) => (a.value.mimeType ?? '').startsWith('image/')).forEach((a) => imageAttachmentIds.add(a.id));
      }
      setLoaded({
        moods: moods.map((m) => m.value),
        habits: habits.map((h) => h.value),
        goals: goals.map((g) => g.value),
        gratitudes: gratitudes.map((g) => g.value),
        milestones: milestones.map((m) => m.value),
        imageAttachmentIds,
      });
    }).catch(() => { if (active) setLoaded(EMPTY_TRACKERS); });
    return () => { active = false; };
  }, [source, year]);

  // Clear decrypted analytics data when vault locks
  useEffect(() => watchLockEvents(() => setLoaded(null)), []);

  const trackers = trackersProp ?? loaded ?? EMPTY_TRACKERS;

  const summary: AnnualWrappedSummary = useMemo(
    () => computeAnnualWrapped(entries, year, trackers),
    [entries, year, trackers],
  );

  return (
    <Card className="p-8">
      <h2 className="text-2xl font-bold mb-6">Annual Wrapped</h2>
      <p className="mb-4 rounded-xl bg-lavender p-3 text-xs text-ink" data-testid="annual-wrapped-privacy">
        Privacy: this recap uses decrypted local data. Readable sharing or export creates an unencrypted copy — keep it private.
      </p>
      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Year</label>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-xl border border-black/5 px-3 py-2 w-auto">
          <option value={new Date().getFullYear() - 1}>{new Date().getFullYear() - 1}</option>
          <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
          <option value={new Date().getFullYear() + 1}>{new Date().getFullYear() + 1}</option>
        </select>
      </div>

      {summary.empty ? (
        <p className="text-sm text-muted mb-4">No entries for {year}. Honest empty state.</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <Card><h3 className="text-xl font-bold">{summary.totalEntries}</h3><p className="text-sm text-muted">Total entries</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.totalWords}</h3><p className="text-sm text-muted">Total words</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.longestStreak}</h3><p className="text-sm text-muted">Longest streak</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.currentStreak}</h3><p className="text-sm text-muted">Current streak</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.mostActiveMonth}</h3><p className="text-sm text-muted">Most active month</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.habitAchievements}</h3><p className="text-sm text-muted">Habit achievements</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.completedGoals.length}</h3><p className="text-sm text-muted">Completed goals</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.milestones.filter((m) => m.achieved).length}</h3><p className="text-sm text-muted">Achieved milestones</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.gratitudeHighlights.length}</h3><p className="text-sm text-muted">Gratitude</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.milestones.length}</h3><p className="text-sm text-muted">Milestones</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.photoMemories.length}</h3><p className="text-sm text-muted">Photo memories</p></Card>
        </div>
      )}

      {Object.keys(summary.moodTrends).length > 0 && (
        <div className="mb-6"><h3 className="text font-medium mb-4">Mood Trends (recorded)</h3><ul className="text-sm">{Object.entries(summary.moodTrends).map(([m, n]) => <li key={m}>{m}: {n}</li>)}</ul></div>
      )}

      <Button onClick={() => window.print()} className="w-full mb-4">Print Recap</Button>
    </Card>
  );
}