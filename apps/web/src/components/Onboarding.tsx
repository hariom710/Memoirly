import { useState, type ChangeEvent } from 'react';
import { PALETTES, loadAppearance, saveAppearance } from '../lib/appearance.js';
import { getSecurityEpoch, useSecurityEpoch } from '../lib/lock-events.js';
import { MODULES, loadNavPrefs, saveNavPrefs, type NavPrefs } from '../lib/navigation.js';
import type { PrivateProfile } from '@memoirly/vault';
import type { ProfileSource } from '../lib/profile.js';
import { requestQuickCreate } from './AppShell.js';
import { Button, Card, Input, Label } from './ui.js';

const STEPS = ['Welcome', 'About you', 'Interests', 'Appearance', 'Your privacy', 'First steps'];

interface Props {
  source: ProfileSource;
  initial?: PrivateProfile | null;
  onFinish: (profile: PrivateProfile) => void;
  onSkip: () => void;
  onDashboard?: () => void;
}

/** Optional, vault-scoped first-run flow. Every step can be skipped or revisited. */
export function Onboarding({ source, initial, onFinish, onSkip, onDashboard }: Props) {
  const [step, setStep] = useState(() => Math.min(STEPS.length - 1, Math.max(0, initial?.onboardingStep ?? 0)));
  const [name, setName] = useState(initial?.preferredName ?? '');
  const [avatar, setAvatar] = useState(initial?.avatar ?? '');
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [navPrefs, setNavPrefs] = useState<NavPrefs>(loadNavPrefs);
  const [busy, setBusy] = useState(false);
  const epoch = useSecurityEpoch();
  const currentSession = () => getSecurityEpoch() === epoch;

  const profile = (done: boolean, atStep?: number): PrivateProfile => ({
    preferredName: name.trim(), avatar: avatar || undefined, interests, onboardingDone: done,
    onboardingStep: done ? undefined : atStep, theme: loadAppearance().palette, modules: navPrefs.pinned,
  });

  const commit = async (done: boolean) => {
    setBusy(true);
    try { await source.save(profile(done)); }
    finally { if (currentSession()) setBusy(false); }
  };

  // Persist position so an interrupted setup resumes without overwriting choices.
  const goToStep = async (target: number) => {
    const bounded = Math.min(STEPS.length - 1, Math.max(0, target));
    setStep(bounded);
    setBusy(true);
    try { await source.save(profile(false, bounded)); }
    catch { /* resume is best-effort; completion still saves the full profile */ }
    finally { if (currentSession()) setBusy(false); }
  };

  const next = async () => {
    if (step < STEPS.length - 1) { await goToStep(step + 1); return; }
    await commit(true);
    if (currentSession()) onFinish(profile(true));
  };
  const skip = async () => { await commit(true); if (currentSession()) onSkip(); };

  const chooseAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 150_000) return;
    const reader = new FileReader();
    reader.onload = () => setAvatar(String(reader.result));
    reader.readAsDataURL(file);
  };

  const toggleInterest = (id: string) => setInterests((current) =>
    current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  const toggleModule = (id: NavPrefs['pinned'][number]) => {
    const nextPrefs = { ...navPrefs, hidden: navPrefs.hidden.includes(id)
      ? navPrefs.hidden.filter((value) => value !== id) : [...navPrefs.hidden, id] };
    setNavPrefs(nextPrefs);
    saveNavPrefs(nextPrefs);
  };

  return (
    <Card className="mx-auto max-w-2xl p-6" data-testid="onboarding">
      <p className="text-xs font-semibold text-brand">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {STEPS.map((label, index) => <span key={label} className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-brand' : 'bg-lavender'}`} />)}
      </div>

      <div className="m-paper mt-5 min-h-64 p-5">
        {step === 0 && <>
          <h2 className="m-title mb-2">Welcome to Memoirly</h2>
          <p className="text-sm text-muted">A quiet, private place for everything you've written, felt and become. This short setup is optional — you can change everything later in Settings.</p>
        </>}
        {step === 1 && <>
          <h2 className="m-title mb-3">What should we call you?</h2>
          <Label htmlFor="onboarding-name">Preferred name</Label>
          <Input id="onboarding-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" />
          <Label htmlFor="onboarding-avatar">Optional avatar</Label>
          <input id="onboarding-avatar" type="file" accept="image/*" onChange={chooseAvatar} className="text-sm" />
          {avatar && <img src={avatar} alt="Chosen avatar" className="mt-2 h-16 w-16 rounded-full object-cover" />}
          <p className="mt-2 text-xs text-muted">Your name and avatar are encrypted inside this vault, not shown before unlock.</p>
        </>}
        {step === 2 && <>
          <h2 className="m-title mb-3">What would you like to explore?</h2>
          <div className="flex flex-wrap gap-2">
            {MODULES.map((module) => (
              <label key={module.id} className="rounded-xl border px-3 py-2 text-sm">
                <input type="checkbox" checked={interests.includes(module.id)} onChange={() => toggleInterest(module.id)} /> {module.label}
              </label>
            ))}
          </div>
        </>}
        {step === 3 && <>
          <h2 className="m-title mb-3">Make it yours</h2>
          <Label htmlFor="onboarding-theme">Theme</Label>
          <select id="onboarding-theme" value={loadAppearance().palette} onChange={(event) => {
            const appearance = loadAppearance();
            const preset = PALETTES.find((item) => item.id === event.target.value);
            if (preset) saveAppearance({ ...appearance, palette: preset.id, theme: preset.theme });
          }} className="w-full rounded-xl border border-line bg-surface p-3">
            {PALETTES.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
          </select>
          <p className="mt-4 text-sm font-medium">Show modules</p>
          <div className="flex flex-wrap gap-2">
            {MODULES.map((module) => (
              <label key={module.id} className="rounded-xl border px-3 py-2 text-sm">
                <input type="checkbox" checked={!navPrefs.hidden.includes(module.id)} onChange={() => toggleModule(module.id)} /> {module.label}
              </label>
            ))}
          </div>
        </>}
        {step === 4 && <>
          <h2 className="m-title mb-3">Your privacy, simply</h2>
          <ul className="space-y-2 text-sm text-muted">
            <li>• Entries are encrypted on this device before they are stored.</li>
            <li>• Your recovery key is the only way back if you forget your password. Keep it offline.</li>
            <li>• The vault auto-locks after inactivity; you can change the delay in Settings.</li>
            <li>• Encrypted backups can be exported from Settings. Readable exports are not encrypted.</li>
          </ul>
        </>}
        {step === 5 && <>
          <h2 className="m-title mb-2">Ready when you are</h2>
          <p className="text-sm text-muted">Write a first entry, or explore the dashboard. Nothing is mandatory.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => requestQuickCreate('journal')}>Write a first entry</Button>
            <Button className="bg-lavender text-ink" onClick={() => { onDashboard?.(); onFinish(profile(true)); }}>Explore dashboard</Button>
          </div>
        </>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button className="bg-lavender text-ink" disabled={step === 0 || busy} onClick={() => void goToStep(step - 1)}>Back</Button>
        <Button onClick={() => void next()} disabled={busy}>{step === STEPS.length - 1 ? 'Finish' : 'Continue'}</Button>
        <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={() => void skip()}>Skip</button>
      </div>
    </Card>
  );
}
