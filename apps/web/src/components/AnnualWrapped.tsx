import { useMemo, useState } from 'react';
import { Button } from './ui';
import { Card } from './ui';
import type { JournalRecord } from '../lib/journal-source';
import { computeAnnualWrapped, EMPTY_TRACKERS, type TrackerData, type AnnualWrappedSummary } from '../lib/analytics';

/** Annual Wrapped - real tracker-based annual summary (Phase 4E M4). */
export function AnnualWrapped({ entries, trackers = EMPTY_TRACKERS }: { entries: JournalRecord[]; trackers?: TrackerData }) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  

  const summary: AnnualWrappedSummary = useMemo(
    () => computeAnnualWrapped(entries, year, trackers),
    [entries, year, trackers],
  );

  

  return (
    <Card className="p-8">
      <h2 className="text-2xl font-bold mb-6">Annual Wrapped</h2>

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
          <Card><h3 className="text-xl font-bold">{summary.gratitudeHighlights.length}</h3><p className="text-sm text-muted">Gratitude</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.milestones.length}</h3><p className="text-sm text-muted">Milestones</p></Card>
          <Card><h3 className="text-xl font-bold">{summary.photoMemories.length}</h3><p className="text-sm text-muted">Photo memories</p></Card>
        </div>
      )}

      {Object.keys(summary.moodTrends).length > 0 && (
        <div className="mb-6">
          <h3 className="text font-medium mb-4">Mood Trends (recorded)</h3>
          <ul className="text-sm">{Object.entries(summary.moodTrends).map(([m, n]) => <li key={m}>{m}: {n}</li>)}</ul>
        </div>
      )}

      <Button onClick={() => window.print()} className="w-full mb-4">Print Recap</Button>
    </Card>
  );
}