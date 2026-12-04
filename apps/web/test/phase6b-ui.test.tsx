import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DEFAULT_APPEARANCE, loadAppearance, resetAppearance, saveAppearance } from '../src/lib/appearance.js';
import { AppearanceSettings } from '../src/components/AppearanceSettings.js';

beforeEach(() => { localStorage.clear(); resetAppearance(); });
afterEach(cleanup);

describe('Phase 6B customization', () => {
  it('persists font size, line spacing and week-start preference', () => {
    saveAppearance({ ...DEFAULT_APPEARANCE, fontSize: 19, lineSpacing: 1.75, weekStart: 1 });
    expect(loadAppearance()).toMatchObject({ fontSize: 19, lineSpacing: 1.75, weekStart: 1 });
    expect(document.documentElement.style.getPropertyValue('--m-base-size')).toBe('19px');
    expect(document.documentElement.style.getPropertyValue('--m-line-height')).toBe('1.75');
  });

  it('offers live controls in appearance settings', () => {
    render(<AppearanceSettings />);
    const panel = screen.getByTestId('appearance-settings');
    fireEvent.change(panel.querySelector('input[aria-label="Font size"]')!, { target: { value: '20' } });
    fireEvent.change(panel.querySelector('select[aria-label="Line spacing"]')!, { target: { value: '1.75' } });
    fireEvent.change(panel.querySelector('select[aria-label="Week starts on"]')!, { target: { value: '1' } });
    expect(document.documentElement.style.getPropertyValue('--m-base-size')).toBe('20px');
    expect(document.documentElement.style.getPropertyValue('--m-line-height')).toBe('1.75');
  });
});
