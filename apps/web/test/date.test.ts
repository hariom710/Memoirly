import { describe, expect, it } from 'vitest';
import { dateKey, displayDate, monthLabel } from '../src/lib/date.js';

describe('date keys', () => {
  it('stays a plain YYYY-MM-DD string', () => {
    expect(dateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(displayDate('2026-01-05')).toContain('January');
    expect(monthLabel(2026, 0)).toBe('January 2026');
  });
});
