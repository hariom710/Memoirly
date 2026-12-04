import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Clock3, Database, FolderOpen, LayoutDashboard, Lock, LogOut, NotebookPen, Settings } from 'lucide-react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { post } from '../lib/api.js';
import { clearSensitiveClipboard, watchLockEvents } from '../lib/lock-events.js';
import { useSession } from '../lib/session.js';
import { Wordmark } from './Brand.js';

const IDLE_MS = 15 * 60 * 1000;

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
          <Link to="/" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Dashboard" title="Dashboard">
            <LayoutDashboard size={19} />
          </Link>
          <Link to="/diary" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Diary" title="Diary">
            <NotebookPen size={19} />
          </Link>
          <Link to="/journal" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Journal" title="Journal">
            <BookOpen size={19} />
          </Link>
          <Link to="/trackers" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Trackers" title="Trackers">
            <BarChart3 size={19} />
          </Link>
          <Link to="/capsules" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Time Capsules" title="Time Capsules">
            <Clock3 size={19} />
          </Link>
          <Link to="/collections" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Collections" title="Collections">
            <FolderOpen size={19} />
          </Link>
          <Link to="/data" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Data" title="Import & export">
            <Database size={19} />
          </Link>
          <Link to="/settings" className="rounded-xl p-2.5 text-muted hover:bg-lavender hover:text-ink" aria-label="Settings">
            <Settings size={19} />
          </Link>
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
