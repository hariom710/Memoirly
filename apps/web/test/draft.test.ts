import { describe, expect, it } from 'vitest';
import { canApplyServerContent } from '../src/lib/draft.js';

const facts = (overrides: Partial<Parameters<typeof canApplyServerContent>[0]> = {}) => ({
  draftDate: '2026-11-29',
  date: '2026-11-29',
  draftJson: JSON.stringify({ content: 'mine', food: 'rice' }),
  lastSavedJson: JSON.stringify({ content: 'server', food: 'rice' }),
  hasOutboxRow: false,
  ...overrides,
});

describe('canApplyServerContent (dirty-draft rule)', () => {
  it('refuses to overwrite a dirty draft on the same date', () => {
    expect(canApplyServerContent(facts())).toBe(false);
  });

  it('applies server data to a clean draft', () => {
    const clean = facts({ draftJson: facts().lastSavedJson });
    expect(canApplyServerContent(clean)).toBe(true);
  });

  it('never applies server data when an outbox row exists, even if clean', () => {
    expect(canApplyServerContent(facts({ draftJson: facts().lastSavedJson, hasOutboxRow: true }))).toBe(false);
  });

  it('applies server data when the draft belongs to another date', () => {
    expect(canApplyServerContent(facts({ draftDate: '2026-11-28' }))).toBe(true);
  });

  it('compares the whole draft, including the food field', () => {
    const foodOnly = facts({
      draftJson: JSON.stringify({ content: 'server', food: 'pasta' }),
      lastSavedJson: JSON.stringify({ content: 'server', food: 'rice' }),
    });
    expect(canApplyServerContent(foodOnly)).toBe(false);
  });
});
