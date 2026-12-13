import type { Entry, HabitValue, GoalValue, GratitudeValue, MilestoneValue, MoodValue } from '@memoirly/vault';
import type { JournalRecord } from './journal-source';

/** Shared annual-wrapped analytics (Phase 4E M4; reusable for Phase 5). */

export interface TrackerData {
  moods: MoodValue[];
  habits: HabitValue[];
  goals: GoalValue[];
  gratitudes: GratitudeValue[];
  milestones: MilestoneValue[];
  /** attachment ids known to be images (mimeType image/*) */
  imageAttachmentIds: Set<string>;
}

export const EMPTY_TRACKERS: TrackerData = {
  moods: [], habits: [], goals: [], gratitudes: [], milestones: [], imageAttachmentIds: new Set(),
};

export interface AnnualWrappedSummary {
  totalEntries: number;
  totalWords: number;
  longestStreak: number;
  currentStreak: number;
  mostActiveMonth: number;
  monthlyActivity: Record<string, number>;
  moodTrends: Record<string, number>;
  habitAchievements: number;
  completedGoals: string[];
  favoriteMemories: JournalRecord[];
  gratitudeHighlights: GratitudeValue[];
  milestones: MilestoneValue[];
  photoMemories: JournalRecord[];
  empty: boolean;
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Strip Markdown syntax so statistics describe readable text, not source markers. */
function stripMarkdownForReading(content: string | undefined | null): string {
  if (!content) return '';
  return content
    .replace(/```[\s\S]*?```/g, ' ') // code blocks
    .replace(/`[^`]*`/g, ' ') // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ') // links
    .replace(/[#>*_~\-`]/g, ' ') // markdown punctuation
    .trim();
}

/** Count words; empty content = 0; Markdown markers stripped. */
export function wordCount(content: string | undefined | null): number {
  const stripped = stripMarkdownForReading(content);
  if (!stripped) return 0;
  return stripped.split(/\s+/).filter(Boolean).length;
}

export interface ReadableStats {
  words: number;
  characters: number;
  minutes: number;
}

/** Word, readable-character and whole-minute reading estimates from visible text. */
export function readableStats(content: string | undefined | null): ReadableStats {
  const stripped = stripMarkdownForReading(content);
  const words = stripped ? stripped.split(/\s+/).filter(Boolean).length : 0;
  return {
    words,
    characters: Array.from(stripped).length,
    minutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 200)),
  };
}

/** Unique local calendar date key yyyy-mm-dd. */
export function localDateKey(d: string | Date): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function inYear(dateStr: string | undefined, year: number): boolean {
  if (!dateStr) return false;
  const key = localDateKey(dateStr);
  return key.startsWith(`${year}-`);
}

/** Compute writing streaks over UNIQUE local calendar dates. */
export function computeStreaks(dates: string[]): { longest: number; current: number } {
  const unique = [...new Set(dates.map((d) => localDateKey(d)).filter(Boolean))].sort();
  if (unique.length === 0) return { longest: 0, current: 0 };
  let longest = 1;
  let current = 1;
  for (let i = 1; i < unique.length; i++) {
    const prev = unique[i - 1]!;
    const curr = unique[i]!;
    const diffDays = Math.round((new Date(curr).getTime() - new Date(prev).getTime()) / 86400000);
    if (diffDays === 1) {
      current++;
      longest = Math.max(longest, current);
    } else if (diffDays > 1) {
      current = 1;
    }
    // diffDays===0 can't happen (unique)
  }
  return { longest, current };
}

/** Deterministic Annual Wrapped computation. */
export function computeAnnualWrapped(
  entries: JournalRecord[],
  year: number,
  trackers: TrackerData = EMPTY_TRACKERS,
): AnnualWrappedSummary {
  // exclude timecapsule/collection; only ordinary entries for stats
  const yearEntries = entries.filter(
    (e) => e.kind !== 'timecapsule' && e.kind !== 'collection' && inYear(e.date, year),
  );

  const totalEntries = yearEntries.length;
  const totalWords = yearEntries.reduce((sum, e) => sum + wordCount(e.content), 0);

  // unique local dates
  const dates = yearEntries.map((e) => e.date).filter((d): d is string => !!d);
  const { longest: longestStreak, current: currentStreak } = computeStreaks(dates);

  // monthly activity + most active month (unique local month keys)
  const monthlyActivity: Record<string, number> = {};
  const monthCounts: Record<string, number> = {};
  yearEntries.forEach((e) => {
    if (!e.date) return;
    const k = localDateKey(e.date);
    const month = Number(k.slice(5, 7)) - 1;
    const short = MONTHS_SHORT[month]!;
    monthlyActivity[short] = (monthlyActivity[short] ?? 0) + 1;
    monthCounts[MONTHS_LONG[month]!] = (monthCounts[MONTHS_LONG[month]!] ?? 0) + 1;
  });
  let mostActiveMonth = 0;
  let maxCount = 0;
  Object.entries(monthCounts).forEach(([month, count]) => {
    const idx = MONTHS_LONG.indexOf(month) + 1;
    if (count > maxCount) { maxCount = count; mostActiveMonth = idx; }
  });

  // mood trends: REAL recorded moods (no fabricated fallback)
  const moodTrends: Record<string, number> = {};
  trackers.moods.filter((m) => inYear(m.date, year)).forEach((m) => {
    moodTrends[m.mood] = (moodTrends[m.mood] ?? 0) + 1;
  });
  // also count ordinary entry mood
  yearEntries.forEach((e) => { if (e.mood) moodTrends[e.mood] = (moodTrends[e.mood] ?? 0) + 1; });

  // habit achievements: ACTUAL completed habits in year
  const habitAchievements = trackers.habits.filter((h) => h.completed && inYear(h.date, year)).length;

  // completed goals: ACTUAL completed goal records (progress>=100 or achieved milestone)
  const completedGoals = trackers.goals
    .filter((g) => inYear(g.date, year) && (g.progress ?? 0) >= 100)
    .map((g) => g.target);
  // also include achieved milestones as completed goals
  trackers.milestones.filter((m) => m.achieved && inYear(m.date, year)).forEach((m) => completedGoals.push(m.title));

  // gratitude: ACTUAL gratitude records in year
  const gratitudeHighlights = trackers.gratitudes.filter((g) => inYear(g.date, year));

  // milestones: ACTUAL milestone records in year
  const milestones = trackers.milestones.filter((m) => inYear(m.date, year));

  // favorites
  const favoriteMemories = yearEntries.filter((e) => e.favourite);

  // photo memories: only VERIFIED image attachments qualify (no arbitrary-attachment fallback)
  const photoMemories = yearEntries.filter((e) =>
    (e.attachments ?? []).some((id) => trackers.imageAttachmentIds.has(id))
  );

  return {
    totalEntries, totalWords, longestStreak, currentStreak, mostActiveMonth,
    monthlyActivity, moodTrends, habitAchievements, completedGoals,
    favoriteMemories, gratitudeHighlights, milestones, photoMemories,
    empty: totalEntries === 0,
  };
}

/** Type re-export for reuse. */
export type { Entry };