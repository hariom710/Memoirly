/** Appearance preferences — local browser state only, never sent to a server. */
export type Theme = 'light' | 'dark' | 'system' | 'sepia' | 'amoled';
export type Palette =
  | 'harmony' | 'blush' | 'peach' | 'lavender' | 'sage'
  | 'vintage' | 'ocean' | 'midnight' | 'noir';
export type Accent = 'lavender' | 'blue' | 'rose' | 'mint' | 'graphite';
export type FontChoice = 'inter' | 'system' | 'serif';
export type Density = 'comfortable' | 'compact';
export type WeekStart = 0 | 1;

export interface Appearance {
  palette: Palette;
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

export interface PalettePreset {
  id: Palette;
  label: string;
  hint: string;
  /** Light/dark mode this preset selects in CSS. */
  theme: Theme;
  /** Reference colours: canvas, blush surface, decorative, secondary, accent. */
  swatches: [string, string, string, string, string];
}

/** Named presets from the signature palette. CSS lives in index.css. */
export const PALETTES: PalettePreset[] = [
  { id: 'harmony', label: 'Emotional Harmony', hint: 'Warm ivory · default', theme: 'light', swatches: ['#FFF8F3', '#F6DFD9', '#E8B8C1', '#C9B6E4', '#A65D72'] },
  { id: 'blush', label: 'Blush Romance', hint: 'Soft rose', theme: 'light', swatches: ['#FFF8F5', '#F8E8E5', '#EBCBC6', '#C98F98', '#A65D72'] },
  { id: 'peach', label: 'Peach Embrace', hint: 'Warm apricot', theme: 'light', swatches: ['#FFF9F2', '#FBE8D8', '#F3CCB5', '#DDA58D', '#A25D45'] },
  { id: 'lavender', label: 'Lavender Dreams', hint: 'Quiet lilac', theme: 'light', swatches: ['#FAF7FF', '#EEE6F7', '#D9C8ED', '#B49AD5', '#6F4E9C'] },
  { id: 'sage', label: 'Sage Serenity', hint: 'Garden green', theme: 'light', swatches: ['#F7F9F3', '#E7EDDF', '#CBD9C0', '#9EB497', '#4F6B54'] },
  { id: 'vintage', label: 'Vintage Letters (Sepia)', hint: 'Old paper', theme: 'sepia', swatches: ['#FCF7ED', '#F1E5D1', '#DFCCAE', '#BDA17C', '#7A5C3C'] },
  { id: 'ocean', label: 'Ocean of Thoughts', hint: 'Cool blue', theme: 'light', swatches: ['#F4F8FA', '#DFEDF2', '#BCD5E0', '#83AEBF', '#3D7089'] },
  { id: 'midnight', label: 'Midnight Romance (Dark)', hint: 'Plum night', theme: 'dark', swatches: ['#19151C', '#27202B', '#42303E', '#92677F', '#E1A9BD'] },
  { id: 'noir', label: 'Midnight Noir (AMOLED)', hint: 'True black', theme: 'amoled', swatches: ['#000000', '#141414', '#252525', '#858585', '#E8E8E8'] },
];

export const DEFAULT_APPEARANCE: Appearance = {
  palette: 'harmony', theme: 'system', accent: 'lavender', font: 'inter', density: 'comfortable',
  fontSize: 16, lineSpacing: 1.5, weekStart: 0,
  transparency: 'full', motion: 'full',
};

/** Preferences saved before palettes existed keep their light/dark intent. */
const LEGACY_PALETTE: Record<Theme, Palette> = {
  light: 'harmony', system: 'harmony', dark: 'midnight', sepia: 'vintage', amoled: 'noir',
};

const KEY = 'memoirly-appearance';

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<Appearance>;
      const value = { ...DEFAULT_APPEARANCE, ...stored };
      if (!stored.palette) value.palette = LEGACY_PALETTE[value.theme] ?? 'harmony';
      return value;
    }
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
  root.dataset.palette = value.palette;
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
