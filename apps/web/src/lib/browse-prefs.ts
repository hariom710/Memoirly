/** Non-sensitive browsing preference only: never stores journal content or decrypted data. */
const KEY = 'memoirly-browse-prefs';

export type BrowseView = 'list' | 'grid' | 'calendar' | 'timeline';

export const BROWSE_VIEWS: BrowseView[] = ['list', 'grid', 'calendar', 'timeline'];

export interface BrowsePrefs {
  view: BrowseView;
}

export const DEFAULT_BROWSE_PREFS: BrowsePrefs = { view: 'list' };

export function loadBrowsePrefs(): BrowsePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_BROWSE_PREFS };
    const parsed = JSON.parse(raw) as Partial<BrowsePrefs>;
    return { view: BROWSE_VIEWS.includes(parsed.view as BrowseView) ? parsed.view as BrowseView : 'list' };
  } catch {
    return { ...DEFAULT_BROWSE_PREFS };
  }
}

export function saveBrowsePrefs(value: BrowsePrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ view: value.view }));
  } catch { /* storage may be unavailable */ }
}
