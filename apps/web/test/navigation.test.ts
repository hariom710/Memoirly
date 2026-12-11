import { beforeEach, describe, expect, it } from 'vitest';
import { loadNavPrefs, orderedModules, saveNavPrefs } from '../src/lib/navigation.js';

describe('navigation preferences', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to the full module list', () => {
    expect(loadNavPrefs().hidden).toEqual([]);
    expect(orderedModules(loadNavPrefs(), 'server').map((module) => module.id)).not.toContain('diagnostics');
    expect(orderedModules(loadNavPrefs(), 'local').map((module) => module.id)).toContain('diagnostics');
  });

  it('persists pin, hide and collapse choices and ignores unknown ids', () => {
    saveNavPrefs({ collapsed: true, hidden: ['data'], pinned: ['journal'], order: ['settings', 'journal', 'bogus' as never] });
    const prefs = loadNavPrefs();
    expect(prefs.collapsed).toBe(true);
    expect(prefs.hidden).toEqual(['data']);
    const ids = orderedModules(prefs, 'server').map((module) => module.id);
    expect(ids[0]).toBe('journal');
    expect(ids).not.toContain('data');
    expect(ids).not.toContain('bogus');
  });
});
