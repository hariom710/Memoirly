import { describe, expect, it } from 'vitest';
import { computeDashboard, rangeBounds, type DashboardData } from '../src/lib/dashboard-analytics.js';
import type { JournalRecord } from '../src/lib/journal-source.js';

const rec = (id: string, date: string, extra: Partial<JournalRecord> = {}): JournalRecord => ({ id, kind: 'entry', date, content: 'hello world', updatedAt: '', ...extra } as JournalRecord);
const base = (entries: JournalRecord[]): DashboardData => ({
  entries, moods: [], habits: [], meals: [], sleeps: [], goals: [], gratitudes: [], dreams: [],
  expenses: [], tasks: [], timelines: [], milestones: [], capsules: [], collections: [], imageAttachmentIds: new Set(),
});

describe('Phase 5 dashboard analytics', () => {
  it('range bounds: 7d, year, all, custom, leap day', () => {
    expect(rangeBounds({ key: '7d' }, '2026-12-04').from).toBe('2026-11-28');
    expect(rangeBounds({ key: 'year' }, '2026-12-04')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(rangeBounds({ key: 'custom', from: '2026-02-28', to: '2026-03-01' }, '2026-12-04')).toEqual({ from: '2026-02-28', to: '2026-03-01' });
    expect(rangeBounds({ key: '7d' }, '2024-03-01').from).toBe('2024-02-24'); // leap year
  });

  it('overview: words, streaks, week/month, favourites, photos, exclusions', () => {
    const data = base([
      rec('a', '2026-12-01', { content: '# Heading\n\n**bold** words', favourite: true, pinned: true, attachments: ['img1'] }),
      rec('b', '2026-12-02', { content: '' }),
      rec('c', '2026-12-03', { tags: ['work'], category: 'journal', mood: 'happy' }),
      { ...rec('cap', '2026-12-02'), kind: 'timecapsule' } as JournalRecord,
      { ...rec('col', '2026-12-02'), kind: 'collection' } as JournalRecord,
    ]);
    data.imageAttachmentIds = new Set(['img1']);
    const s = computeDashboard(data, { key: 'all' }, '2026-12-04');
    expect(s.totalEntries).toBe(3);
    expect(s.totalWords).toBeGreaterThan(0);
    expect(s.longestStreak).toBe(3);
    expect(s.currentStreak).toBe(3);
    expect(s.entriesThisWeek).toBe(3);
    expect(s.entriesThisMonth).toBe(3);
    expect(s.favourites).toBe(1);
    expect(s.pinned).toBe(1);
    expect(s.photoMemories).toBe(1);
    expect(s.journalMoods['happy']).toBe(1);
    expect(s.tags['work']).toBe(1);
    expect(s.categories['journal']).toBe(1);
  });

  it('life analytics: habits, sleep, goals, mood, tasks, achievements, expenses by currency', () => {
    const data = base([]);
    data.moods = [{ date: '2026-12-01', mood: 'happy' }, { date: '2025-12-01', mood: 'sad' }];
    data.habits = [{ date: '2026-12-01', completed: true }, { date: '2026-12-02', completed: false }];
    data.sleeps = [{ date: '2026-12-01', durationMinutes: 420 }, { date: '2026-12-02', durationMinutes: 480 }];
    data.goals = [{ date: '2026-12-01', target: 'A', progress: 100 }, { date: '2026-12-01', target: 'B', progress: 30 }];
    data.tasks = [{ date: '2026-12-01', completed: false, deadline: '2026-01-01' }];
    data.milestones = [{ date: '2026-12-01', title: 'M', achieved: true }];
    data.expenses = [{ date: '2026-12-01', amount: 10, currency: 'USD' }, { date: '2026-12-01', amount: 20, currency: 'EUR' }];
    data.dreams = [{ date: '2026-12-01', lucid: true }];
    data.gratitudes = [{ date: '2026-12-01', text: 'x' }];
    const s = computeDashboard(data, { key: 'year' }, '2026-12-04');
    expect(s.moodDistribution['happy']).toBe(1);
    expect(s.moodDistribution['sad']).toBeUndefined();
    expect(s.habitCompleted).toBe(1);
    expect(s.avgSleep).toBe(450);
    expect(s.goalsCompleted).toBe(1);
    expect(s.goalsActive).toBe(1);
    expect(s.tasksOverdue).toBe(1);
    expect(s.achievements).toBe(1);
    expect(s.expenseByCurrency).toEqual({ USD: 10, EUR: 20 });
    expect(s.lucidDreams).toBe(1);
    expect(s.gratitudeCount).toBe(1);
  });

  it('honest empty states and unavailable stats', () => {
    const s = computeDashboard(base([]), { key: 'all' }, '2026-12-04');
    expect(s.avgSleep).toBeNull();
    expect(s.totalEntries).toBe(0);
    expect(s.mostActiveMonth).toBeNull();
  });
});
