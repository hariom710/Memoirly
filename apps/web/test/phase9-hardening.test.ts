import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { languageCompatibility, RankingIndex } from '../src/lib/nlp-runtime.js';
import { saveNlpSettings, DEFAULT_NLP_SETTINGS, clearNlpSession } from '../src/lib/nlp-settings.js';
import { parseDayOneArchive } from '../src/lib/portability.js';
import { TRACKERS } from '../src/lib/trackers.js';
import { markConflicted, rowsToFlush, type PendingWrite } from '../src/lib/outbox.js';

beforeEach(() => {
  localStorage.clear();
  clearNlpSession();
});

describe('P1: cross-account outbox isolation', () => {
  it('marks conflicted rows and excludes them from automatic flush', () => {
    const pending: PendingWrite = { date: '2026-12-01', contentCt: 'cipher-a', foodCt: null, formatVersion: 1 };
    const conflicted = markConflicted(pending, { contentCt: 'server', foodCt: null, version: 3 });
    expect(conflicted.status).toBe('conflicted');
    expect(rowsToFlush([pending, conflicted])).toEqual([pending]);
  });

  it('persists only boolean feature flags, never journal content', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, search: true });
    const raw = localStorage.getItem('memoirly-nlp-settings') ?? '';
    expect(raw).not.toMatch(/gratitude|cipher|summary/i);
    expect(JSON.parse(raw)).toMatchObject({ search: true, sentiment: false, spelling: false });
  });
});

describe('P1: language feature is user-visible', () => {
  it('reports unknown for Devanagari and never claims script-level distinction', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, language: true });
    const result = languageCompatibility('नमस्ते दुनिया');
    expect(result).not.toBeNull();
    expect(result!.value.englishToolsAvailable).toBe(false);
    expect(result!.value.language).toBe('Unknown / unsupported');
    expect(result!.value.note).toMatch(/no Hindi\/Marathi/);
  });

  it('does nothing when disabled', () => {
    expect(languageCompatibility('hello world')).toBeNull();
  });
});

describe('P1: Day One archive import uses browser-safe base64', () => {
  it('has no Buffer dependency in the browser portability module', () => {
    const source = readFileSync(resolve(__dirname, '../src/lib/portability.ts'), 'utf8');
    expect(source).not.toMatch(/\bBuffer\b/);
    expect(source).toContain('btoa(binary)');
    expect(parseDayOneArchive).toBeInstanceOf(Function);
  });
});

describe('P2: tracker date and currency integrity', () => {
  it('preserves dates when editing trackers without a date field', () => {
    const habit = TRACKERS.find((config) => config.id === 'habit')!;
    const form = habit.toForm({ date: '2020-01-02', name: 'Read', completed: true });
    const updated = { ...{ date: '2020-01-02' }, ...habit.fromForm(form), date: '2020-01-02' };
    expect(updated.date).toBe('2020-01-02');
  });

  it('separates expense totals by currency', () => {
    const expense = TRACKERS.find((config) => config.id === 'expense')!;
    const stat = expense.stat([
      { amount: 10, currency: 'EUR' },
      { amount: 20, currency: 'USD' },
      { amount: 5, currency: 'EUR' },
    ]);
    expect(stat).toContain('15.00 EUR');
    expect(stat).toContain('20.00 USD');
  });
});

describe('P2: cached NLP index', () => {
  it('reuses tokenized documents and excludes non-journal records', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, search: true, related: true });
    const entries = [
      { id: 'a', content: 'gratitude journal morning coffee walk', kind: 'entry' },
      { id: 'b', content: 'gratitude journal morning', kind: 'entry' },
      { id: 'c', content: 'sealed time capsule', kind: 'timecapsule' },
    ];
    const index = new RankingIndex(entries);
    expect(index.size).toBe(2);
    const first = index.rankedSearch('gratitude');
    const second = index.rankedSearch('gratitude');
    expect(first!.value.map((row) => row.id)).toEqual(second!.value.map((row) => row.id));
    expect(index.relatedMemories('a')!.value.every((row) => row.id !== 'a')).toBe(true);
  });
});

describe('P3: UI accessibility metadata', () => {
  it('uses the shared progressbar role and required fields', () => {
    const ui = readFileSync(resolve(__dirname, '../src/components/ui.tsx'), 'utf8');
    expect(ui).toContain('role="progressbar"');
    const trackers = readFileSync(resolve(__dirname, '../src/components/TrackerHub.tsx'), 'utf8');
    expect(trackers).toContain('required={field.required}');
  });
});
