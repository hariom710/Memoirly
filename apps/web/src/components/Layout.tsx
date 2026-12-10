import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Clock3, Database, FolderOpen, LayoutDashboard, Lock, LogOut, NotebookPen, Settings } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { post } from '../lib/api.js';
import { clearSensitiveClipboard, watchLockEvents } from '../lib/lock-events.js';
import { useSession } from '../lib/session.js';
import { Wordmark } from './Brand.js';

const IDLE_MS = 15 * 60 * 1000;

/** Selected nav items borrow the module tint; others stay neutral. */
const navClass = (active: boolean, module?: string) =>
  `rounded-xl p-2.5 ${active ? (module ? 'm-module-chip' : 'bg-lavender text-ink') : 'text-muted hover:bg-lavender hover:text-ink'}`;

function useAutoLock() {
  const lock = useSession((state) => state.lock);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const lockNow = () => { lock(); clearSensitiveClipboard(); };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(lockNow, IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'focus'] as const;
    events.forEach((event) => window.addEventListener(event, reset));
    window.addEventListener('beforeunload', lockNow);
    const stopLockEvents = watchLockEvents(lockNow);
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
      window.removeEventListener('beforeunload', lockNow);
      stopLockEvents();
    };
  }, [lock]);
}

export function Layout() {
  const username = useSession((state) => state.username);
  const lock = useSession((state) => state.lock);
  const navigate = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  useAutoLock();

  const lockNow = () => { lock(); clearSensitiveClipboard(); };
  const logout = async () => {
    await post('/auth/logout', {});
    lockNow();
    navigate('/login');
  };

  return (
    <div className="min-h-screen p-4 md:p-8">
      <header className="mx-auto mb-8 flex max-w-6xl items-center justify-between">
        <div>
          <Wordmark compact />
          <p className="mt-1 text-xs text-muted">Your memories. Your privacy. · {username}</p>
        </div>
        <button type="button" aria-label="Toggle navigation" aria-expanded={navOpen}
          onClick={() => setNavOpen((open) => !open)}
          className="m-press rounded-xl border border-black/10 px-3 py-2 text-sm md:hidden">Menu</button>
        <nav aria-label="Primary" className={`${navOpen ? 'flex' : 'hidden'} m-glass md:flex flex-wrap items-center gap-1 rounded-2xl p-1`}>
          <NavLink to="/" end aria-label="Dashboard" title="Dashboard" className={({ isActive }) => navClass(isActive)}>
            <LayoutDashboard size={19} />
          </NavLink>
          <NavLink to="/diary" aria-label="Diary" title="Diary" className={({ isActive }) => navClass(isActive)}>
            <NotebookPen size={19} />
          </NavLink>
          <NavLink to="/journal" aria-label="Journal" title="Journal" data-module="journal" className={({ isActive }) => navClass(isActive, 'journal')}>
            <BookOpen size={19} />
          </NavLink>
          <NavLink to="/trackers" aria-label="Trackers" title="Trackers" className={({ isActive }) => navClass(isActive)}>
            <BarChart3 size={19} />
          </NavLink>
          <NavLink to="/capsules" aria-label="Time Capsules" title="Time Capsules" data-module="capsules" className={({ isActive }) => navClass(isActive, 'capsules')}>
            <Clock3 size={19} />
          </NavLink>
          <NavLink to="/collections" aria-label="Collections" title="Collections" data-module="collections" className={({ isActive }) => navClass(isActive, 'collections')}>
            <FolderOpen size={19} />
          </NavLink>
          <NavLink to="/data" aria-label="Data" title="Import & export" className={({ isActive }) => navClass(isActive)}>
            <Database size={19} />
          </NavLink>
          <NavLink to="/settings" aria-label="Settings" className={({ isActive }) => navClass(isActive)}>
            <Settings size={19} />
          </NavLink>
          <button onClick={lockNow} className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Lock vault" title="Lock vault">
            <Lock size={19} />
          </button>
          <button onClick={logout} className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Log out" title="Log out">
            <LogOut size={19} />
          </button>
        </nav>
      </header>
      <Outlet />
    </div>
  );
}
