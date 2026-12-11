import { useEffect, useState, type ChangeEvent } from 'react';
import type { PrivateProfile } from '@memoirly/vault';
import { setProfileName } from '../lib/profile-cache.js';
import { getSecurityEpoch, useSecurityEpoch } from '../lib/lock-events.js';
import type { ProfileSource } from '../lib/profile.js';
import { MODULES } from '../lib/navigation.js';
import { Button, Card, Input, Label } from './ui.js';

/** Encrypted profile editor; never renders before unlock. */
export function PrivateProfileSettings({ source, onRevisit }: {
  source: ProfileSource;
  onRevisit: (profile: PrivateProfile) => void;
}) {
  const [profile, setProfile] = useState<PrivateProfile | null>(null);
  const [message, setMessage] = useState('');
  const epoch = useSecurityEpoch();
  const currentSession = () => getSecurityEpoch() === epoch;

  useEffect(() => {
    let active = true;
    source.read().then((value) => {
      if (!active || !currentSession()) return;
      setProfile(value ?? { preferredName: '', interests: [], onboardingDone: true });
      setProfileName(value?.preferredName ?? '');
    }).catch(() => {});
    return () => { active = false; };
  }, [source, epoch]);

  const save = async () => {
    if (!profile) return;
    try {
      await source.save(profile);
      if (!currentSession()) return;
      setProfileName(profile.preferredName);
      setMessage('Private profile saved encrypted.');
    } catch { if (currentSession()) setMessage('Could not save the private profile.'); }
  };

  const avatarChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !profile) return;
    if (!file.type.startsWith('image/')) { setMessage('Choose an image file.'); return; }
    if (file.size > 150_000) { setMessage('Choose an image under 150 KB.'); return; }
    const reader = new FileReader();
    reader.onload = () => setProfile({ ...profile, avatar: String(reader.result) });
    reader.readAsDataURL(file);
  };

  if (!profile) return <Card className="p-5"><p role="status" className="text-sm text-muted">Loading private profile…</p></Card>;

  return (
    <Card className="p-5" data-testid="private-profile">
      <h2 className="m-title mb-2">Private profile</h2>
      <p className="mb-4 text-sm text-muted">Encrypted inside this vault. This is separate from the alias visible before unlock.</p>
      <Label htmlFor="profile-name">Preferred name</Label>
      <Input id="profile-name" value={profile.preferredName} onChange={(event) => setProfile({ ...profile, preferredName: event.target.value })} />
      <Label htmlFor="profile-avatar">Optional avatar</Label>
      <input id="profile-avatar" type="file" accept="image/*" onChange={avatarChange} className="text-sm" />
      {profile.avatar && <>
        <img src={profile.avatar} alt="Private avatar" className="mt-2 h-16 w-16 rounded-full object-cover" />
        <Button className="mt-2 bg-lavender text-ink px-3 py-1 text-xs" onClick={() => setProfile({ ...profile, avatar: undefined })}>Remove avatar</Button>
      </>}
      <p className="mt-4 text-sm font-medium">Interests</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {MODULES.map((module) => (
          <label key={module.id} className="rounded-xl border px-3 py-2 text-sm">
            <input type="checkbox" checked={profile.interests.includes(module.id)} onChange={() => setProfile({
              ...profile,
              interests: profile.interests.includes(module.id)
                ? profile.interests.filter((id) => id !== module.id) : [...profile.interests, module.id],
            })} /> {module.label}
          </label>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => void save()}>Save private profile</Button>
        <Button className="bg-lavender text-ink" onClick={() => onRevisit(profile)}>Revisit onboarding</Button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </Card>
  );
}
