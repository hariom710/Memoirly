import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, ChevronDown, ChevronLeft, ChevronRight,
  Clock3, Database, FolderOpen, LayoutDashboard, Lock, LogOut, Menu, NotebookPen,
  Plus, Redo2, Settings, Stethoscope, Trash2, Undo2,
} from 'lucide-react';
import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { clearActionHistory, redo, undo, useActionHistory } from '../lib/action-history.js';
import { useSecurityEpoch } from '../lib/lock-events.js';
import { UndoToast } from './ui.js';
import { loadNavPrefs, moduleById, orderedModules, saveNavPrefs, type ModuleId } from '../lib/navigation.js';
import { listVaultAliases } from '../lib/vault-registry.js';
import { getProfileName, subscribeProfileName } from '../lib/profile-cache.js';
import { Wordmark } from './Brand.js';

const ICONS: Record<ModuleId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard, diary: NotebookPen, journal: BookOpen, trackers: BarChart3,
  capsules: Clock3, collections: FolderOpen, data: Database, settings: Settings,
  diagnostics: Stethoscope, trash: Trash2,
};

/** Ask the destination screen to open its existing creation flow. */
export function requestQuickCreate(kind: 'journal' | 'mood'): void {
  window.setTimeout(() => window.dispatchEvent(new CustomEvent('memoirly-quick-create', { detail: { kind } })), 0);
}

interface Props {
  mode: 'server' | 'local';
  current: ModuleId;
  username?: string | null;
  vaultLabel?: string;
  vaultIds?: string[];
  activeVaultId?: string | null;
  onNavigate: (id: ModuleId) => void;
  /** Server mode exposes real links so deep links, keyboard and E2E selectors work. */
  linkTo?: (id: ModuleId) => string;
  onLock: () => void;
  onLogout?: () => void;
  onSwitchVault?: (id: string) => void;
  onNewVault?: () => void;
  children: ReactNode;
}

export function AppShell(props: Props) {
  const { mode, current, onNavigate, onLock, onLogout, children } = props;
  const [prefs, setPrefs] = useState(loadNavPrefs);
  const [navOpen, setNavOpen] = useState(true);
  const [accountOpen, setAccountOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(() => Boolean(document.fullscreenElement));
  const epoch = useSecurityEpoch();
  const actions = useActionHistory();
  const history = useRef<ModuleId[]>([current]);
  const cursor = useRef(0);
  const [, redraw] = useReducer((value: number) => value + 1, 0);
  const modules = orderedModules(prefs, mode);
  const def = moduleById(current);
  const aliases = listVaultAliases();
  const profileName = useSyncExternalStore(subscribeProfileName, getProfileName, () => '');

  // History, menus and quick-create state never survive a lock or vault switch.
  // The action history is also cleared by its own epoch subscription, but we
  // clear it here explicitly on unmount (logout/navigation away) as well.
  useEffect(() => {
    history.current = [current]; cursor.current = 0;
    setAccountOpen(false); setQuickOpen(false); setNavOpen(true);
    clearActionHistory();
    redraw();
    return () => clearActionHistory();
  }, [epoch]);

  useEffect(() => {
    if (history.current[cursor.current] === current) return;
    history.current = [...history.current.slice(0, cursor.current + 1), current];
    cursor.current = history.current.length - 1;
    redraw();
  }, [current]);

  useEffect(() => {
    const update = () => setFocusMode(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  // Context-aware Undo/Redo shortcuts. Native text fields and contenteditable
  // (Tiptap) keep their own history; we only handle real application actions.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.isContentEditable || target.closest('[contenteditable="true"]')
      )) return;
      const key = event.key.toLowerCase();
      const isRedo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.metaKey);
      const isUndo = key === 'z' && !event.shiftKey;
      if (!isUndo && !isRedo) return;
      if (isUndo && !actions.canUndo) return;
      if (isRedo && !actions.canRedo) return;
      event.preventDefault();
      void (isUndo ? undo() : redo());
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions.canUndo, actions.canRedo]);

  const go = (id: ModuleId) => { setAccountOpen(false); setQuickOpen(false); onNavigate(id); };
  const back = () => { if (cursor.current > 0) { cursor.current -= 1; onNavigate(history.current[cursor.current]!); } };
  const forward = () => { if (cursor.current < history.current.length - 1) { cursor.current += 1; onNavigate(history.current[cursor.current]!); } };
  const quickCreate = (kind: 'journal' | 'mood') => {
    setQuickOpen(false);
    go(kind === 'journal' ? 'journal' : 'trackers');
    requestQuickCreate(kind);
  };

  return (
    <div className="min-h-screen bg-canvas p-3 md:p-5">
      <header className={`${focusMode ? 'hidden' : 'flex'} m-glass sticky top-2 z-30 mb-4 flex-wrap items-center gap-2 rounded-2xl p-2 md:top-4`}>
        <button type="button" aria-label="Toggle navigation" title="Toggle sidebar" aria-expanded={navOpen}
          onClick={() => setNavOpen((open) => !open)}
          className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink md:hidden"><Menu size={19} /></button>
        <Wordmark compact />
        <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-1 items-center gap-1 text-sm text-muted sm:flex">
          <span>Home</span><ChevronRight size={14} aria-hidden="true" />
          <span className="truncate font-medium text-ink">{def.label}</span>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Back" title="Back" disabled={cursor.current === 0} onClick={back}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink disabled:opacity-40"><ArrowLeft size={18} /></button>
          <button type="button" aria-label="Forward" title="Forward" disabled={cursor.current >= history.current.length - 1} onClick={forward}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink disabled:opacity-40"><ArrowRight size={18} /></button>
          <button type="button" aria-label="Undo" title="Undo (Ctrl/Cmd+Z)" disabled={!actions.canUndo || actions.busy}
            onClick={() => { void undo(); }}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink disabled:opacity-40"><Undo2 size={18} /></button>
          <button type="button" aria-label="Redo" title="Redo (Ctrl/Cmd+Shift+Z)" disabled={!actions.canRedo || actions.busy}
            onClick={() => { void redo(); }}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink disabled:opacity-40"><Redo2 size={18} /></button>
          {mode === 'local' && props.onNewVault && <button type="button" aria-label="New vault" title="New vault"
            onClick={() => { setAccountOpen(false); props.onNewVault?.(); }}
            className="m-press hidden rounded-xl px-3 py-2 text-sm text-muted hover:bg-lavender hover:text-ink sm:block">New vault</button>}
          {onLogout && <button type="button" aria-label="Log out" title="Log out"
            onClick={() => { setAccountOpen(false); onLogout(); }}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink"><LogOut size={18} /></button>}
          <button type="button" aria-label="Lock vault" title="Lock vault" onClick={() => { setAccountOpen(false); onLock(); }}
            className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink"><Lock size={18} /></button>
          <div className="relative">
            <button type="button" aria-label="Quick create" title="Quick create" aria-expanded={quickOpen}
              onClick={() => { setQuickOpen((open) => !open); setAccountOpen(false); }}
              className="m-press rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink"><Plus size={18} /></button>
            {quickOpen && (
              <div role="menu" aria-label="Quick create" className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-line bg-surface p-2 shadow-sm">
                <button role="menuitem" type="button" onClick={() => quickCreate('journal')} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender">New journal entry</button>
                <button role="menuitem" type="button" onClick={() => quickCreate('mood')} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender">New mood entry</button>
              </div>
            )}
          </div>
          <div className="relative">
            <button type="button" aria-label="Account menu" aria-expanded={accountOpen}
              onClick={() => { setAccountOpen((open) => !open); setQuickOpen(false); }}
              className="m-press flex items-center gap-1 rounded-xl p-2 text-sm text-muted hover:bg-lavender hover:text-ink">
              <span className="max-w-28 truncate">{profileName || props.vaultLabel || props.username || 'Account'}</span><ChevronDown size={14} />
            </button>
            {accountOpen && (
              <div role="menu" aria-label="Account menu" className="absolute right-0 top-full z-40 mt-2 w-64 space-y-1 rounded-xl border border-line bg-surface p-2 shadow-sm">
                {mode === 'local' && props.vaultIds && (
                  <label className="block px-2 py-1 text-xs text-muted">
                    Switch vault
                    <select aria-label="Switch vault" value={props.activeVaultId ?? ''}
                      onChange={(event) => { setAccountOpen(false); props.onSwitchVault?.(event.target.value); }}
                      className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-sm text-ink">
                      {props.vaultIds.map((id) => <option key={id} value={id}>{aliases[id] ?? id.slice(0, 8)}</option>)}
                    </select>
                  </label>
                )}
                <button role="menuitem" type="button" onClick={() => go('settings')} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender">Settings</button>
                <button role="menuitem" type="button" onClick={() => go('settings')} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender">Appearance</button>
                {mode === 'local' && props.onNewVault && <button role="menuitem" type="button"
                  onClick={() => { setAccountOpen(false); props.onNewVault?.(); }}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender">New vault</button>}
                <button role="menuitem" type="button" onClick={() => { setAccountOpen(false); onLock(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender"><Lock size={16} />Lock vault</button>
                {onLogout && <button role="menuitem" type="button" onClick={onLogout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-lavender"><LogOut size={16} />Log out</button>}
              </div>
            )}
          </div>
        </div>
      </header>

      <UndoToast />
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 md:flex-row">
        <aside style={focusMode ? { display: 'none' } : undefined}
          className={`${navOpen ? 'block' : 'hidden'} w-full md:w-auto`} aria-label="Application navigation">
          <div className="m-glass sticky top-24 rounded-2xl p-2">
            <button type="button" aria-label={prefs.collapsed ? 'Expand sidebar' : 'Compact sidebar'}
              title={prefs.collapsed ? 'Expand sidebar' : 'Compact sidebar'}
              onClick={() => {
                const next = { ...prefs, collapsed: !prefs.collapsed };
                setPrefs(next);
                saveNavPrefs(next);
              }}
              className="mb-2 flex w-full items-center justify-center rounded-xl p-2 text-muted hover:bg-lavender hover:text-ink">
              {prefs.collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
              {!prefs.collapsed && <span className="ml-2 hidden text-sm md:inline">Collapse</span>}
            </button>
            <nav aria-label="Main navigation" className="flex flex-row flex-wrap gap-1 md:flex-col">
              {modules.map((module) => {
                const Icon = ICONS[module.id];
                const active = current === module.id;
                const className = `m-press flex items-center gap-2 rounded-xl p-2.5 text-sm ${active ? (module.module ? 'm-module-chip' : 'bg-lavender text-ink') : 'text-muted hover:bg-lavender hover:text-ink'} ${prefs.collapsed ? 'justify-center' : ''}`;
                const content = <>
                  <Icon size={19} aria-hidden="true" />
                  {!prefs.collapsed && <span className="truncate">{module.label}</span>}
                </>;
                const common = {
                  key: module.id, title: module.label, 'aria-label': module.label,
                  'aria-current': active ? ('page' as const) : undefined, 'data-module': module.module, className,
                };
                return props.linkTo ? (
                  <a {...common} href={props.linkTo(module.id)}
                    onClick={(event) => { event.preventDefault(); go(module.id); }}>{content}</a>
                ) : (
                  <button {...common} type="button" onClick={() => go(module.id)}>{content}</button>
                );
              })}
            </nav>
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
