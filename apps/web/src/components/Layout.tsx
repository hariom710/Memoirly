import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { post } from '../lib/api.js';
import { clearSensitiveClipboard, getSecurityEpoch, useSecurityEpoch, watchLockEvents } from '../lib/lock-events.js';
import { moduleById, type ModuleId } from '../lib/navigation.js';
import { useSession } from '../lib/session.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { serverProfileSource } from '../lib/profile.js';
import { setProfileName } from '../lib/profile-cache.js';
import { AppShell } from './AppShell.js';
import { Onboarding } from './Onboarding.js';
import type { PrivateProfile } from '@memoirly/vault';

const IDLE_MS = 15 * 60 * 1000;

const MODULE_BY_PATH: Record<string, ModuleId> = {
  '/': 'dashboard', '/diary': 'diary', '/journal': 'journal', '/trackers': 'trackers',
  '/capsules': 'capsules', '/collections': 'collections', '/data': 'data', '/settings': 'settings',
  '/trash': 'trash',
};

function useAutoLock(onLock: () => void) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(onLock, IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'focus'] as const;
    events.forEach((event) => window.addEventListener(event, reset));
    window.addEventListener('beforeunload', onLock);
    const stopLockEvents = watchLockEvents(onLock);
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
      window.removeEventListener('beforeunload', onLock);
      stopLockEvents();
    };
  }, [onLock]);
}

export function Layout() {
  const username = useSession((state) => state.username);
  const keys = useSession((state) => state.keys);
  const lock = useSession((state) => state.lock);
  const journalSource = useMemo(() => keys ? serverJournalSource(keys) : null, [keys]);
  const profileSource = useMemo(() => journalSource ? serverProfileSource(journalSource) : null, [journalSource]);
  const [privateProfile, setPrivateProfile] = useState<PrivateProfile | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const epoch = useSecurityEpoch();
  const navigate = useNavigate();
  const location = useLocation();
  const current = MODULE_BY_PATH[location.pathname] ?? 'dashboard';

  const lockNow = useCallback(() => {
    lock();
    clearSensitiveClipboard();
    navigate('/login', { replace: true });
  }, [lock, navigate]);
  useAutoLock(lockNow);

  useEffect(() => {
    const revisit = () => setShowOnboarding(true);
    window.addEventListener('memoirly-revisit-onboarding', revisit);
    return () => window.removeEventListener('memoirly-revisit-onboarding', revisit);
  }, []);

  useEffect(() => {
    if (!profileSource || !journalSource) return;
    let active = true;
    const currentSession = () => active && getSecurityEpoch() === epoch;
    void (async () => {
      const existing = await profileSource.read().catch(() => null);
      if (!currentSession()) return;
      if (existing) {
        setPrivateProfile(existing);
        setProfileName(existing.preferredName ?? '');
        setShowOnboarding(!existing.onboardingDone || existing.onboardingStep !== undefined);
        return;
      }
      const entries = await journalSource.listEntries().catch(() => []);
      if (!currentSession()) return;
      if (entries.length === 0) setShowOnboarding(true);
      else await profileSource.save({ preferredName: '', interests: [], onboardingDone: true });
    })();
    return () => { active = false; };
  }, [profileSource, journalSource, epoch]);

  const logout = async () => {
    await post('/auth/logout', {});
    lockNow();
  };

  return (
    <AppShell
      mode="server"
      current={current}
      username={username}
      vaultLabel={privateProfile?.preferredName || username || undefined}
      onNavigate={(id) => navigate(moduleById(id).path)}
      linkTo={(id) => moduleById(id).path}
      onLock={lockNow}
      onLogout={() => void logout()}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {showOnboarding && profileSource && (
          <Onboarding key={privateProfile ? `step-${privateProfile.onboardingStep ?? 0}` : 'new'} source={profileSource} initial={privateProfile}
            onFinish={(value) => { setPrivateProfile(value); setProfileName(value.preferredName ?? ''); setShowOnboarding(false); }}
            onSkip={() => setShowOnboarding(false)}
            onDashboard={() => navigate('/')} />
        )}
        <Outlet />
      </div>
    </AppShell>
  );
}
