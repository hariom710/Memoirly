import { describe, expect, it } from 'vitest';
import { computeAnnualWrapped, computeStreaks, wordCount, EMPTY_TRACKERS, type TrackerData } from '../src/lib/analytics.js';
import type { JournalRecord } from '../src/lib/journal-source.js';

function rec(over: Partial<JournalRecord> & { id: string; date: string }): JournalRecord {
  return { kind: 'entry', title: '', content: '', updatedAt: '', ...over } as JournalRecord;
}

describe('Annual Wrapped deterministic analytics (M4)', () => {
  it('wordCount handles empty + Markdown', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount(undefined)).toBe(0);
    expect(wordCount(null)).toBe(0);
    expect(wordCount('hello world')).toBe(2);
    expect(wordCount('# Title\n\nSome **bold** text with [link](http://x) and ![img](a.png)')).toBeGreaterThan(3);
    expect(wordCount('```code\nblock\n```')).toBe(0);
  });

  it('writing streaks use unique local calendar dates', () => {
    // two entries same day count once
    expect(computeStreaks(['2026-06-01', '2026-06-01', '2026-06-02', '2026-06-03'])).toEqual({ longest: 3, current: 3 });
    expect(computeStreaks(['2026-06-01', '2026-06-03'])).toEqual({ longest: 1, current: 1 });
    expect(computeStreaks([])).toEqual({ longest: 0, current: 0 });
    // year boundary
    expect(computeStreaks(['2025-12-31', '2026-01-01']).longest).toBe(2);
  });

  const trackers: TrackerData = {
    moods: [{ date: '2026-06-01', mood: 'happy', createdAt: 'x' }, { date: '2026-06-02', mood: 'happy', createdAt: 'x' }],
    habits: [{ date: '2026-06-01', name: 'run', completed: true, createdAt: 'x' }, { date: '2026-06-01', name: 'read', completed: false, createdAt: 'x' }],
    goals: [{ date: '2026-06-01', target: 'marathon', deadline: '2026-12-31', progress: 100, createdAt: 'x' }, { date: '2026-06-01', target: 'x', deadline: 'x', progress: 50, createdAt: 'x' }],
    gratitudes: [{ date: '2026-06-01', text: 'thank you', createdAt: 'x' }],
    milestones: [{ date: '2026-06-01', title: 'first', achieved: true, createdAt: 'x' }],
    imageAttachmentIds: new Set(['img1']),
  };

  it('uses actual tracker records, no fabricated fallback', () => {
    const entries = [rec({ id: 'e1', date: '2026-06-01', content: 'hello world', mood: 'sad', attachments: ['img1', 'doc1'] }), rec({ id: 'e2', date: '2026-06-02', content: '', favourite: true })];
    const s = computeAnnualWrapped(entries, 2026, trackers);
    expect(s.totalEntries).toBe(2);
    expect(s.totalWords).toBe(2);
    // mood: real recorded (tracker + entry mood), no fabricated 1/3
    expect(s.moodTrends['happy']).toBe(2);
    expect(s.moodTrends['sad']).toBe(1);
    expect(s.moodTrends['Sad'] ?? 0).toBe(0);
    // habit achievements = actual completed
    expect(s.habitAchievements).toBe(1);
    // completed goals = actual progress>=100 + achieved milestone
    expect(s.completedGoals).toContain('marathon');
    expect(s.completedGoals).toContain('first');
    expect(s.completedGoals.length).toBe(2);
    // gratitude actual records
    expect(s.gratitudeHighlights.length).toBe(1);
    expect(s.gratitudeHighlights[0]!.text).toBe('thank you');
    // milestones actual
    expect(s.milestones.length).toBe(1);
    // photo memories = actual image attachment
    expect(s.photoMemories.some((e) => e.id === 'e1')).toBe(true);
    // favorites
    expect(s.favoriteMemories.some((e) => e.id === 'e2')).toBe(true);
  });

  it('excludes timecapsule/collection + dateless + other years; honest empty', () => {
    const entries = [
      rec({ id: 'cap', date: '2026-06-01', kind: 'timecapsule', content: 'secret' }),
      rec({ id: 'col', date: '2026-06-01', kind: 'collection', title: 'x' }),
      rec({ id: 'other', date: '2025-06-01', content: 'nope' }),
      { ...rec({ id: 'nodate', date: '2026-06-01' }), date: undefined } as unknown as JournalRecord,
    ];
    const s = computeAnnualWrapped(entries, 2026, EMPTY_TRACKERS);
    expect(s.totalEntries).toBe(0);
    expect(s.empty).toBe(true);
    expect(s.totalWords).toBe(0);
  });

  it('no fabricated mood fallback', () => {
    const s = computeAnnualWrapped([rec({ id: 'e', date: '2026-06-01', content: 'x' })], 2026, EMPTY_TRACKERS);
    expect(Object.keys(s.moodTrends).length).toBe(0);
  });

  it('selected-year filtering across all tracker statistics', () => {
    const entries = [
      rec({ id: 'a', date: '2026-01-15', content: 'hello', mood: 'happy', attachments: ['img'] }),
      rec({ id: 'b', date: '2025-01-15', content: 'old' }),
    ];
    const trackers: TrackerData = {
      moods: [{ date: '2026-02-01', mood: 'happy', createdAt: '' }, { date: '2025-02-01', mood: 'sad', createdAt: '' }],
      habits: [{ date: '2026-03-01', name: 'run', completed: true, createdAt: '' }, { date: '2025-03-01', name: 'run', completed: true, createdAt: '' }],
      goals: [{ date: '2026-04-01', target: 'done', deadline: '', progress: 100, createdAt: '' }, { date: '2025-04-01', target: 'old', deadline: '', progress: 100, createdAt: '' }],
      gratitudes: [{ date: '2026-05-01', text: 'now', createdAt: '' }, { date: '2025-05-01', text: 'then', createdAt: '' }],
      milestones: [{ date: '2026-06-01', title: 'now', achieved: true, createdAt: '' }, { date: '2025-06-01', title: 'then', achieved: true, createdAt: '' }],
      imageAttachmentIds: new Set(['img']),
    };
    const s = computeAnnualWrapped(entries, 2026, trackers);
    expect(s.totalEntries).toBe(1);
    expect(s.moodTrends['happy']).toBe(2); // tracker + entry, both 2026
    expect(s.moodTrends['sad']).toBeUndefined();
    expect(s.habitAchievements).toBe(1);
    expect(s.completedGoals).toEqual(['done', 'now']); // goal + achieved milestone, separate from 2025
    expect(s.gratitudeHighlights.map((g) => g.text)).toEqual(['now']);
    expect(s.milestones.map((m) => m.title)).toEqual(['now']);
    expect(s.photoMemories.map((e) => e.id)).toEqual(['a']);
  });

  it('never counts arbitrary attachments as photos', () => {
    const entries = [rec({ id: 'x', date: '2026-06-01', content: 'x', attachments: ['doc', 'img'] })];
    const s = computeAnnualWrapped(entries, 2026, { ...EMPTY_TRACKERS, imageAttachmentIds: new Set(['img']) });
    expect(s.photoMemories.map((e) => e.id)).toEqual(['x']);
    const none = computeAnnualWrapped(entries, 2026, EMPTY_TRACKERS);
    expect(none.photoMemories.length).toBe(0);
  });
});