import { useState, useEffect, useRef } from 'react';
import { Button } from './ui';
import { Card, ErrorText } from './ui';

export function AnnualWrapped({ entries }: { entries: any[] }) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [summary, setSummary] = useState<{
    totalEntries: number;
    totalWords: number;
    longestStreak: number;
    mostActiveMonth: number;
    monthlyActivity: Record<string, number>;
    moodTrends: Record<string, number>;
    habitAchievements: Record<string, number>;
    completedGoals: string[];
    favoriteMemories: any[];
    gratitudeHighlights: any[];
    milestones: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const printRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Calculate annual summary - placeholder
    setLoading(false);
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

      <Button onClick={handlePrint} className="w-full mb-4">
        Print Recap
      </Button>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}