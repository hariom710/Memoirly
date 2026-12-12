/** Non-sensitive navigation preferences and the shared module registry. */
export type ModuleId = 'dashboard' | 'diary' | 'journal' | 'trackers' | 'capsules' | 'collections' | 'data' | 'settings' | 'diagnostics' | 'trash';

export interface ModuleDef {
  id: ModuleId;
  label: string;
  path: string;
  /** Module colour identity used for active nav tints (where one exists). */
  module?: string;
  localOnly?: boolean;
}

export const MODULES: ModuleDef[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/' },
  { id: 'diary', label: 'Diary', path: '/diary' },
  { id: 'journal', label: 'Journal', path: '/journal', module: 'journal' },
  { id: 'trackers', label: 'Trackers', path: '/trackers' },
  { id: 'capsules', label: 'Time Capsules', path: '/capsules', module: 'capsules' },
  { id: 'collections', label: 'Collections', path: '/collections', module: 'collections' },
  { id: 'data', label: 'Data', path: '/data' },
  { id: 'settings', label: 'Settings', path: '/settings' },
  { id: 'diagnostics', label: 'Diagnostics', path: '', localOnly: true },
  { id: 'trash', label: 'Recently Deleted', path: '/trash' },
];

export interface NavPrefs {
  collapsed: boolean;
  hidden: ModuleId[];
  pinned: ModuleId[];
  order: ModuleId[];
}

const KEY = 'memoirly-nav-prefs';
const DEFAULT: NavPrefs = {
  collapsed: false,
  hidden: [],
  pinned: [],
  order: MODULES.map((module) => module.id),
};

export function loadNavPrefs(): NavPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT, order: [...DEFAULT.order] };
    const stored = JSON.parse(raw) as Partial<NavPrefs>;
    const known = MODULES.map((module) => module.id);
    const clean = (list: unknown) => Array.isArray(list) ? list.filter((id): id is ModuleId => known.includes(id as ModuleId)) : [];
    const order = clean(stored.order);
    return {
      collapsed: stored.collapsed === true,
      hidden: clean(stored.hidden),
      pinned: clean(stored.pinned),
      order: [...order, ...known.filter((id) => !order.includes(id))],
    };
  } catch { return { ...DEFAULT, order: [...DEFAULT.order] }; }
}

export function saveNavPrefs(value: NavPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
}

/** Visible modules: pinned first, then the saved order, minus hidden modules. */
export function orderedModules(prefs: NavPrefs, mode: 'server' | 'local'): ModuleDef[] {
  const ids = [...prefs.pinned, ...prefs.order.filter((id) => !prefs.pinned.includes(id))];
  const unique = [...new Set(ids)].filter((id) => !prefs.hidden.includes(id));
  return unique
    .map((id) => MODULES.find((module) => module.id === id))
    .filter((module): module is ModuleDef => Boolean(module) && (mode === 'local' || module?.localOnly !== true));
}

export function moduleById(id: ModuleId): ModuleDef {
  return MODULES.find((module) => module.id === id) ?? MODULES[0]!;
}
