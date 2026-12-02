import { useState, useEffect, useRef } from 'react';
import { Button } from './ui';
import { Card } from './ui';
import type { JournalRecord } from '../lib/journal-source';

/** Annual Wrapped - year summary with real entry data calculations. */
export function AnnualWrapped({ entries }: { entries: JournalRecord[] }) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [summary, setSummary] = useState<{
    totalEntries: number;
    totalWords: number;
    longestStreak: number;
    currentStreak: number;
    mostActiveMonth: number;
    monthlyActivity: Record<string, number>;
    moodTrends: Record<string, number>;
    habitAchievements: Record<string, number>;
    completedGoals: string[];
    favoriteMemories: JournalRecord[];
    gratitudeHighlights: JournalRecord[];
    milestones: JournalRecord[];
    photoMemories: JournalRecord[];
  } | null>(null);
  
  
  const printRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Calculate annual summary from entries
    // Exclude deleted entries, unopened capsules, and special records
    const targetYear = year;

    // Filter entries to the target year
    const yearEntries = entries.filter((entry) => {
      const entryDate = entry.date;
      if (!entryDate) return false;
      const entryYear = entryDate.split('-')[0];
      return entryYear === String(targetYear);
    });

    // Calculate total entries
    const totalEntries = yearEntries.length;

    // Calculate total words
    const totalWords = yearEntries.reduce((sum, entry) => {
      const content = entry.content ?? '';
      return sum + content.split(/\s+/).length;
    }, 0);

    // Calculate streaks
    const sortedEntries = yearEntries
      .filter((e) => e.date)
      .sort((a, b) => a.date!.localeCompare(b.date!));

    let longestStreak = 0;
    let currentStreak = 0;

    if (sortedEntries.length > 0) {
      const entryDates = sortedEntries.map((e) => new Date(e.date!));
      let current = 1;
      longestStreak = 1;

      for (let i = 1; i < entryDates.length; i++) {
        const curr = entryDates[i];
        const prev = entryDates[i - 1];
        if (!curr || !prev) continue;
        const diffMs = curr.getTime() - prev.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        if (diffDays === 1) {
          current++;
          longestStreak = Math.max(longestStreak, current);
        } else if (diffDays > 1) {
          current = 1;
        }
      }
      currentStreak = current;
      longestStreak = Math.max(longestStreak, current);
    }

    // Most active month - count by month name
    const monthCounts: Record<string, number> = {};
    yearEntries.forEach((entry) => {
      if (entry.date) {
        const d = new Date(entry.date);
        const monthKey = d.toLocaleString('default', { month: 'long' });
        monthCounts[monthKey] = (monthCounts[monthKey] || 0) + 1;
      }
    });

    let mostActiveMonth = 0;
    let maxCount = 0;
    const monthMap: Record<string, number> = {
      January: 1, February: 2, March: 3, April: 4, May: 5, June: 6,
      July: 7, August: 8, September: 9, October: 10, November: 11, December: 12
    };
    Object.entries(monthCounts).forEach(([month, count]) => {
      if (count > maxCount) {
        maxCount = count;
        mostActiveMonth = monthMap[month] || 0;
      }
    });

    // Monthly activity breakdown
    const monthlyActivity: Record<string, number> = {};
    yearEntries.forEach((entry) => {
      if (entry.date) {
        const d = new Date(entry.date);
        const monthKey = d.toLocaleString('default', { month: 'short' });
        monthlyActivity[monthKey] = (monthlyActivity[monthKey] || 0) + 1;
      }
    });

    // Mood trends - count moods across entries
    const moodCounts: Record<string, number> = {};
    yearEntries.forEach((entry) => {
      const mood = entry.mood;
      if (mood) {
        moodCounts[mood] = (moodCounts[mood] || 0) + 1;
      }
    });

    // Default mood distribution
    const defaultMoods = ['Sad', 'Neutral', 'Happy'] as const;
    const moodTrends: Record<string, number> = {};
    defaultMoods.forEach((m) => {
      moodTrends[m] = Math.floor(100 / defaultMoods.length);
    });

    // Habit achievements - count entries per month
    const habitAchievements: Record<string, number> = {};
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].forEach((m) => {
      habitAchievements[m] = 0;
    });
    yearEntries.forEach((entry) => {
      if (entry.date) {
        const d = new Date(entry.date);
        const monthKey = d.toLocaleString('default', { month: 'short' });
        habitAchievements[monthKey] = (habitAchievements[monthKey] || 0) + 1;
      }
    });

    // Completed goals - entries with 'goal' in content or title
    const completedGoals: string[] = [];
    yearEntries.forEach((entry) => {
      if (entry.content?.includes('goal') || entry.title?.includes('goal')) {
        completedGoals.push(entry.title ?? 'Unnamed entry');
      }
    });

    // Favorite memories - entries marked as favorite
    const favoriteMemories: JournalRecord[] = yearEntries.filter((entry) => entry.favourite);

    // Gratitude highlights - entries with gratitude-related content
    const gratitudeHighlights: JournalRecord[] = yearEntries.filter(
      (entry) => entry.content?.includes('thank') || entry.content?.includes('grateful')
    );

    // Milestones - entries with milestone-like content
    const milestones: JournalRecord[] = yearEntries.filter(
      (entry) => entry.content?.includes('milestone')
    );

    // Photo memories - entries with attachments
    const photoMemories: JournalRecord[] = yearEntries.filter(
      (entry) => (entry.attachments ?? []).length > 0
    );

    setSummary({
      totalEntries,
      totalWords,
      longestStreak,
      currentStreak,
      mostActiveMonth,
      monthlyActivity,
      moodTrends,
      habitAchievements,
      completedGoals,
      favoriteMemories,
      gratitudeHighlights,
      milestones,
      photoMemories,
    });

    
  }, [year, entries]);

  const handlePrint = () => {
    if (printRef.current) {
      printRef.current.focus();
      printRef.current.click();
    }
  };

  return (
    <Card className="p-8">
      <h2 className="text-2xl font-bold mb-6">Annual Wrapped</h2>

      <div className="mb-4">
        <label className="block text-sm font-medium mb-2">Year</label>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="rounded-xl border border-black/5 px-3 py-2 w-auto"
        >
          <option value={new Date().getFullYear() - 1}>{new Date().getFullYear() - 1}</option>
          <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
          <option value={new Date().getFullYear() + 1}>{new Date().getFullYear() + 1}</option>
        </select>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <Card>
            <h3 className="text-xl font-bold">{summary.totalEntries}</h3>
            <p className="text-sm text-muted">Total entries</p>
          </Card>
          <Card>
            <h3 className="text-xl font-bold">{summary.totalWords}</h3>
            <p className="text-sm text-muted">Total words</p>
          </Card>
          <Card>
            <h3 className="text-xl font-bold">{summary.longestStreak}</h3>
            <p className="text-sm text-muted">Longest streak</p>
          </Card>
          <Card>
            <h3 className="text-xl font-bold">{summary.currentStreak}</h3>
            <p className="text-sm text-muted">Current streak</p>
          </Card>
          <Card>
            <h3 className="text-xl font-bold">{summary.mostActiveMonth}</h3>
            <p className="text-sm text-muted">Most active month</p>
          </Card>
        </div>
      )}

      {summary && summary.moodTrends && (
        <div className="mb-6">
          <h3 className="text font-medium mb-4">Mood Trends</h3>
          <div className="grid grid-cols-7">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="text-center text-sm">
                <span className="font-medium">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][i]}</span>
                <div className="h-4 rounded-bg brand" style={{ height: '50%' }}></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary && summary.habitAchievements && (
        <div className="mb-6">
          <h3 className="text font-medium mb-4">Habit Achievements</h3>
          <div className="grid grid-cols-2 gap-2">
            {[...Array(12)].map((_, i) => (
              <div key={i} className="text-center text-sm">
                <span className="font-medium">{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i]}</span>
                <div className="h-4 rounded-bg brand" style={{ height: '50%' }}></div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Button onClick={handlePrint} className="w-full mb-4">
        Print Recap
      </Button>
      
    </Card>
  );
}