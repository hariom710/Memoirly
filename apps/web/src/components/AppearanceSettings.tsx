import { useState } from 'react';
import { Button, Card, Label } from './ui.js';
import {
  applyAppearance, loadAppearance, resetAppearance, saveAppearance,
  type Accent, type Appearance, type Density, type FontChoice, type Theme,
} from '../lib/appearance.js';

const THEMES: Array<[Theme, string]> = [
  ['light', 'Light'], ['dark', 'Dark'], ['system', 'System'], ['sepia', 'Sepia'], ['amoled', 'AMOLED'],
];
const ACCENTS: Array<[Accent, string]> = [
  ['lavender', 'Lavender'], ['blue', 'Blue'], ['rose', 'Rose'], ['mint', 'Mint'], ['graphite', 'Graphite'],
];
const FONTS: Array<[FontChoice, string]> = [['inter', 'Inter'], ['system', 'System'], ['serif', 'Serif']];
const DENSITIES: Array<[Density, string]> = [['comfortable', 'Comfortable'], ['compact', 'Compact']];

/** Live appearance preview with persistent local preferences. */
export function AppearanceSettings() {
  const [value, setValue] = useState<Appearance>(loadAppearance);
  const update = (patch: Partial<Appearance>) => {
    const next = { ...value, ...patch };
    setValue(next);
    applyAppearance(next); // live preview, committed via Save
  };

  return (
    <div data-testid="appearance-settings">
    <Card className="p-5">
      <h2 className="m-title mb-1">Appearance</h2>
      <p className="mb-4 text-sm text-muted">Make Memoirly yours. Preferences stay on this device.</p>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label>Theme</Label>
          <div className="flex flex-wrap gap-2">
            {THEMES.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={value.theme === key}
                onClick={() => update({ theme: key })}
                className={`m-press rounded-xl border px-3 py-2 text-sm ${value.theme === key ? 'border-brand bg-lavender text-ink' : 'border-black/10'}`}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <Label>Accent</Label>
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={value.accent === key} aria-label={`Accent ${label}`}
                onClick={() => update({ accent: key })}
                className={`m-press flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${value.accent === key ? 'border-brand bg-lavender' : 'border-black/10'}`}>
                <span data-accent={key} className="h-3 w-3 rounded-full" style={{ background: 'var(--m-accent)' }} />{label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Typeface</Label>
          <select aria-label="Typeface" value={value.font} onChange={(e) => update({ font: e.target.value as FontChoice })} className="w-full rounded-xl border border-black/10 bg-surface px-3 py-2">
            {FONTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div>
          <Label>Density</Label>
          <div className="flex gap-2">
            {DENSITIES.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={value.density === key} onClick={() => update({ density: key })}
                className={`m-press rounded-xl border px-3 py-2 text-sm ${value.density === key ? 'border-brand bg-lavender' : 'border-black/10'}`}>{label}</button>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="appearance-font-size">Font size</Label>
          <input id="appearance-font-size" aria-label="Font size" type="range" min={14} max={22} step={1} value={value.fontSize}
            onChange={(e) => update({ fontSize: Number(e.target.value) })} className="w-full" />
          <span className="text-xs text-muted">{value.fontSize}px</span>
        </div>
        <div>
          <Label htmlFor="appearance-line-spacing">Line spacing</Label>
          <select id="appearance-line-spacing" aria-label="Line spacing" value={value.lineSpacing} onChange={(e) => update({ lineSpacing: Number(e.target.value) })} className="w-full rounded-xl border border-black/10 bg-surface px-3 py-2">
            <option value={1.35}>Compact</option><option value={1.5}>Default</option><option value={1.75}>Relaxed</option><option value={2}>Generous</option>
          </select>
        </div>
        <div>
          <Label htmlFor="appearance-week-start">Week starts on</Label>
          <select id="appearance-week-start" aria-label="Week starts on" value={value.weekStart} onChange={(e) => update({ weekStart: Number(e.target.value) as 0 | 1 })} className="w-full rounded-xl border border-black/10 bg-surface px-3 py-2">
            <option value={0}>Sunday</option><option value={1}>Monday</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.transparency === 'reduced'} onChange={(e) => update({ transparency: e.target.checked ? 'reduced' : 'full' })} aria-label="Reduced transparency" /> Reduced transparency</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.motion === 'reduced'} onChange={(e) => update({ motion: e.target.checked ? 'reduced' : 'full' })} aria-label="Reduced motion" /> Reduced motion</label>
      </div>

      <div className="m-glass mt-4 rounded-2xl p-4" aria-label="Appearance preview">
        <p className="font-medium">Live preview</p>
        <p className="text-sm text-muted">Cards, controls and colours update as you choose.</p>
        <Button className="m-press mt-3 px-4 py-2 text-sm" onClick={() => update({ density: value.density === 'comfortable' ? 'compact' : 'comfortable' })}>
          Toggle density
        </Button>
      </div>

      <div className="mt-4 flex gap-2">
        <Button onClick={() => saveAppearance(value)}>Save appearance</Button>
        <Button className="bg-lavender text-ink" onClick={() => { const next = resetAppearance(); setValue(next); }}>Reset defaults</Button>
      </div>
    </Card>
    </div>
  );
}
