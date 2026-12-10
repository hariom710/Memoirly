/** Shared NLP feature settings. Every feature is OFF by default.
 *
 * These are non-sensitive preferences (booleans only). No journal content,
 * derived scores, keywords or summaries are stored here. All NLP processing
 * happens after unlock, in memory, inside the client. Switching vaults,
 * locking or logging out clears the in-memory session via `clearNlpSession`.
 */
export type NlpFeature =
  | 'spelling'
  | 'sentiment'
  | 'summaries'
  | 'tags'
  | 'search'
  | 'related'
  | 'language';

export const NLP_FEATURES: ReadonlyArray<NlpFeature> = [
  'spelling', 'sentiment', 'summaries', 'tags', 'search', 'related', 'language',
];

export type NlpSettings = Record<NlpFeature, boolean>;

export const DEFAULT_NLP_SETTINGS: NlpSettings = Object.freeze({
  spelling: false,
  sentiment: false,
  summaries: false,
  tags: false,
  search: false,
  related: false,
  language: false,
});

const STORAGE_KEY = 'memoirly-nlp-settings';

/** Load settings. Missing/invalid values fall back to disabled. */
export function loadNlpSettings(): NlpSettings {
  const result: NlpSettings = { ...DEFAULT_NLP_SETTINGS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    for (const feature of NLP_FEATURES) {
      const value = parsed[feature];
      result[feature] = value === true;
    }
  } catch { /* corrupted or unavailable storage -> all disabled */ }
  return result;
}

/** Save settings (booleans only). */
export function saveNlpSettings(settings: NlpSettings): void {
  const safe: NlpSettings = { ...DEFAULT_NLP_SETTINGS };
  for (const feature of NLP_FEATURES) safe[feature] = settings[feature] === true;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch { /* ignore */ }
}

/** Is a specific feature enabled? Always false when the feature is unknown. */
export function isNlpEnabled(feature: NlpFeature): boolean {
  return loadNlpSettings()[feature] === true;
}

/** A monotonically increasing session generation. Used to reject stale results. */
let sessionGeneration = 0;
/** Opaque vault identifier currently associated with in-memory NLP state. */
let sessionVaultId: string | null = null;

/** Clear all in-memory NLP state. Called on lock, logout and vault switching. */
export function clearNlpSession(): void {
  sessionGeneration += 1;
  sessionVaultId = null;
}

/** Begin a new vault-scoped session, invalidating all prior results. */
export function beginNlpSession(vaultId: string): number {
  sessionGeneration += 1;
  sessionVaultId = vaultId;
  return sessionGeneration;
}

/** Current generation; results created with a different generation are stale. */
export function nlpGeneration(): number { return sessionGeneration; }
/** Current vault id for in-memory indexes, or null when locked. */
export function nlpVaultId(): string | null { return sessionVaultId; }
