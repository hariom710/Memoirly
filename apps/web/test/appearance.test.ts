import { beforeEach, describe, expect, it } from 'vitest';
import { applyAppearance, DEFAULT_APPEARANCE, loadAppearance, resetAppearance, saveAppearance } from '../src/lib/appearance.js';

beforeEach(() => { localStorage.clear(); resetAppearance(); });

describe('Phase 6 appearance tokens', () => {
  it('defaults to system and persists custom choices locally', () => {
    expect(loadAppearance()).toEqual(DEFAULT_APPEARANCE);
    saveAppearance({ ...DEFAULT_APPEARANCE, theme: 'sepia', accent: 'rose', density: 'compact', transparency: 'reduced', motion: 'reduced' });
    expect(loadAppearance()).toMatchObject({ theme: 'sepia', accent: 'rose', density: 'compact' });
    expect(document.documentElement.dataset.theme).toBe('sepia');
    expect(document.documentElement.dataset.accent).toBe('rose');
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(document.documentElement.dataset.transparency).toBe('reduced');
    expect(document.documentElement.dataset.motion).toBe('reduced');
  });

  it('maps System to the active OS scheme', () => {
    applyAppearance({ ...DEFAULT_APPEARANCE, theme: 'system' });
    expect(['light', 'dark']).toContain(document.documentElement.dataset.theme);
  });

  it('reset restores defaults', () => {
    saveAppearance({ ...DEFAULT_APPEARANCE, theme: 'amoled' });
    expect(resetAppearance()).toEqual(DEFAULT_APPEARANCE);
    expect(localStorage.length).toBe(0);
  });

  it('ships Emotional Harmony as the default palette', () => {
    expect(DEFAULT_APPEARANCE.palette).toBe('harmony');
    expect(document.documentElement.dataset.palette).toBe('harmony');
  });

  it('persists and applies a named palette', () => {
    saveAppearance({ ...DEFAULT_APPEARANCE, palette: 'sage', theme: 'light' });
    expect(loadAppearance().palette).toBe('sage');
    expect(document.documentElement.dataset.palette).toBe('sage');
  });

  it('maps preferences saved before palettes existed without losing light/dark intent', () => {
    localStorage.setItem('memoirly-appearance', JSON.stringify({ theme: 'amoled', accent: 'lavender' }));
    expect(loadAppearance().palette).toBe('noir');
    localStorage.setItem('memoirly-appearance', JSON.stringify({ theme: 'dark' }));
    expect(loadAppearance().palette).toBe('midnight');
    localStorage.setItem('memoirly-appearance', JSON.stringify({ theme: 'sepia' }));
    expect(loadAppearance().palette).toBe('vintage');
  });
});
