import { useCallback, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { post } from '../lib/api.js';
import { clearSensitiveClipboard, watchLockEvents } from '../lib/lock-events.js';
import { moduleById, type ModuleId } from '../lib/navigation.js';
import { useSession } from '../lib/session.js';
import { AppShell } from './AppShell.js';

const IDLE_MS = 15 * 60 * 1000;

const MODULE_BY_PATH: Record<string, ModuleId> = {
  '/': 'dashboard', '/diary': 'diary', '/journal': 'journal', '/trackers': 'trackers',
  '/capsules': 'capsules', '/collections': 'collections', '/data': 'data', '/settings': 'settings',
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
  const lock = useSession((state) => state.lock);
  const navigate = useNavigate();
  const location = useLocation();
  const current = MODULE_BY_PATH[location.pathname] ?? 'dashboard';

  const lockNow = useCallback(() => {
    lock();
    clearSensitiveClipboard();
    navigate('/login', { replace: true });
  }, [lock, navigate]);
  useAutoLock(lockNow);

  const logout = async () => {
    await post('/auth/logout', {});
    lockNow();
  };

  return (
    <AppShell
      mode="server"
      current={current}
      username={username}
      onNavigate={(id) => navigate(moduleById(id).path)}
      onLock={lockNow}
      onLogout={() => void logout()}
    >
      <div className="mx-auto max-w-6xl"><Outlet /></div>
    </AppShell>
  );
}
