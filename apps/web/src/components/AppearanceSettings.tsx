import { useState } from 'react';
import { Button, Card, Label } from './ui.js';
import {
  applyAppearance, loadAppearance, resetAppearance, saveAppearance, PALETTES,
  type Accent, type Appearance, type Density, type FontChoice,
} from '../lib/appearance.js';
import { MODULES, loadNavPrefs, saveNavPrefs, type NavPrefs } from '../lib/navigation.js';

const ACCENTS: Array<[Accent, string]> = [
  ['lavender', 'Lavender'], ['blue', 'Blue'], ['rose', 'Rose'], ['mint', 'Mint'], ['graphite', 'Graphite'],
];
const FONTS: Array<[FontChoice, string]> = [['inter', 'Inter'], ['system', 'System'], ['serif', 'Serif']];
const DENSITIES: Array<[Density, string]> = [['comfortable', 'Comfortable'], ['compact', 'Compact']];

/** Live appearance preview with persistent local preferences. */
export function AppearanceSettings() {
  const [value, setValue] = useState<Appearance>(loadAppearance);
  const [navPrefs, setNavPrefs] = useState<NavPrefs>(loadNavPrefs);
  const updateNav = (patch: Partial<NavPrefs>) => {
    const next = { ...navPrefs, ...patch };
    setNavPrefs(next);
    saveNavPrefs(next);
  };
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

      <Label>Theme</Label>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label="Theme presets">
        {PALETTES.map((preset) => {
          const selected = value.palette === preset.id;
          return (
            <button key={preset.id} type="button" aria-pressed={selected}
              data-testid={`theme-preset-${preset.id}`}
              onClick={() => update({ palette: preset.id, theme: preset.theme })}
              className={`m-press flex items-center gap-3 rounded-xl border p-2.5 text-left text-sm ${selected ? 'border-brand bg-lavender text-ink' : 'border-black/10'}`}>
              <span className="flex shrink-0 gap-0.5" aria-hidden="true">
                {preset.swatches.map((colour) => (
                  <span key={colour} className="h-5 w-2.5 rounded-sm border border-black/10" style={{ background: colour }} />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{preset.label}</span>
                <span className="block truncate text-xs text-muted">{preset.hint}</span>
              </span>
              {selected && <span className="ml-auto text-xs font-semibold text-brand">Selected</span>}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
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
          <Label htmlFor="appearance-follow-system">System appearance</Label>
          <label className="flex items-center gap-2 text-sm">
            <input id="appearance-follow-system" type="checkbox" checked={value.theme === 'system'}
              onChange={(e) => update({ theme: e.target.checked ? 'system' : PALETTES.find((p) => p.id === value.palette)?.theme ?? 'light' })} />
            Follow my system light/dark setting
          </label>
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

      <div className="m-card mt-4 rounded-2xl p-4" aria-label="Appearance preview">
        <p className="font-medium">Live preview</p>
        <p className="text-sm text-muted">Cards, controls and colours update as you choose.</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="m-module-chip rounded-lg px-2 py-1" data-module="journal">Journal</span>
          <span className="m-module-chip rounded-lg px-2 py-1" data-module="mood">Mood</span>
          <span className="m-module-chip rounded-lg px-2 py-1" data-module="gratitude">Gratitude</span>
          <span className="m-module-chip rounded-lg px-2 py-1" data-module="sleep">Sleep</span>
        </div>
        <div className="m-paper mt-3 p-3 text-sm">Dear diary, today I noticed something small and good.</div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button className="m-press px-4 py-2 text-sm" onClick={() => update({ density: value.density === 'comfortable' ? 'compact' : 'comfortable' })}>
            Toggle density
          </Button>
          <span className="rounded-lg px-2 py-1 text-xs" style={{ background: 'var(--m-success-soft)', color: 'var(--m-success)' }}>✓ Saved</span>
          <span className="rounded-lg px-2 py-1 text-xs" style={{ background: 'var(--m-danger-soft)', color: 'var(--m-danger)' }}>⚠ Needs attention</span>
        </div>
      </div>

      <div className="m-card mt-4 rounded-2xl p-4" aria-label="Navigation preferences">
        <p className="font-medium">Navigation</p>
        <p className="text-sm text-muted">Pin, hide or reorder modules. These are non-sensitive layout choices saved on this device.</p>
        <ul className="mt-3 space-y-2">
          {MODULES.map((module, index) => (
            <li key={module.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="min-w-28 font-medium">{module.label}</span>
              <label className="flex items-center gap-1"><input type="checkbox" aria-label={`Show ${module.label}`}
                checked={!navPrefs.hidden.includes(module.id)}
                onChange={(e) => updateNav({ hidden: e.target.checked ? navPrefs.hidden.filter((id) => id !== module.id) : [...navPrefs.hidden, module.id] })} /> Show</label>
              <label className="flex items-center gap-1"><input type="checkbox" aria-label={`Pin ${module.label}`}
                checked={navPrefs.pinned.includes(module.id)}
                onChange={(e) => updateNav({ pinned: e.target.checked ? [...navPrefs.pinned, module.id] : navPrefs.pinned.filter((id) => id !== module.id) })} /> Pin</label>
              <Button className="px-2 py-1 text-xs" aria-label={`Move ${module.label} up`} disabled={index === 0}
                onClick={() => { const order = [...navPrefs.order]; [order[index - 1], order[index]] = [order[index]!, order[index - 1]!]; updateNav({ order }); }}>↑</Button>
              <Button className="px-2 py-1 text-xs" aria-label={`Move ${module.label} down`} disabled={index === MODULES.length - 1}
                onClick={() => { const order = [...navPrefs.order]; [order[index + 1], order[index]] = [order[index]!, order[index + 1]!]; updateNav({ order }); }}>↓</Button>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => saveAppearance(value)}>Save appearance</Button>
        <Button className="bg-lavender text-ink" onClick={() => { const saved = loadAppearance(); setValue(saved); applyAppearance(saved); }}>Cancel</Button>
        <Button className="bg-lavender text-ink" onClick={() => { const next = resetAppearance(); setValue(next); }}>Reset to default</Button>
      </div>
    </Card>
    </div>
  );
}
