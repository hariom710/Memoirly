/** Appearance preferences — local browser state only, never sent to a server. */
export type Theme = 'light' | 'dark' | 'system' | 'sepia' | 'amoled';
export type Accent = 'lavender' | 'blue' | 'rose' | 'mint' | 'graphite';
export type FontChoice = 'inter' | 'system' | 'serif';
export type Density = 'comfortable' | 'compact';
export type WeekStart = 0 | 1;

export interface Appearance {
  theme: Theme;
  accent: Accent;
  font: FontChoice;
  density: Density;
  fontSize: number;
  lineSpacing: number;
  weekStart: WeekStart;
  transparency: 'full' | 'reduced';
  motion: 'full' | 'reduced';
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'system', accent: 'lavender', font: 'inter', density: 'comfortable',
  fontSize: 16, lineSpacing: 1.5, weekStart: 0,
  transparency: 'full', motion: 'full',
};

const KEY = 'memoirly-appearance';

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_APPEARANCE, ...(JSON.parse(raw) as Partial<Appearance>) };
  } catch { /* ignore malformed preferences */ }
  return { ...DEFAULT_APPEARANCE };
}

export function saveAppearance(value: Appearance): void {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
  applyAppearance(value);
}

export function resetAppearance(): Appearance {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  applyAppearance(DEFAULT_APPEARANCE);
  return { ...DEFAULT_APPEARANCE };
}

export function applyAppearance(value: Appearance): void {
  const root = document.documentElement;
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  const theme = value.theme === 'system' ? (systemDark ? 'dark' : 'light') : value.theme;
  root.dataset.theme = theme;
  root.dataset.accent = value.accent;
  root.dataset.font = value.font;
  root.dataset.density = value.density;
  root.dataset.transparency = value.transparency;
  root.dataset.motion = value.motion;
  root.style.setProperty('--m-base-size', `${value.fontSize}px`);
  root.style.setProperty('--m-line-height', String(value.lineSpacing));
}

/** Apply preferences at startup and follow OS theme changes while in System mode. */
export function installAppearance(): () => void {
  const current = loadAppearance();
  applyAppearance(current);
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  const listener = () => { if (loadAppearance().theme === 'system') applyAppearance(loadAppearance()); };
  media?.addEventListener?.('change', listener);
  return () => media?.removeEventListener?.('change', listener);
}
