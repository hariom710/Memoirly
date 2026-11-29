import { ApiError, api, type Entry } from './api.js';
import { localDb, type CipherEntry } from './db.js';

/** Same version-based conflict handling as web: If-Match, visible warning, keep local copy. */
export async function flushOutbox(token: string, warn: (message: string) => void): Promise<void> {
  for (const pending of localDb.pending()) {
    try {
      const saved = await api.putEntry(
        token,
        pending.date,
        {
          contentCt: pending.contentCt,
          foodCt: pending.foodCt,
          formatVersion: pending.formatVersion,
        },
        pending.version,
      );
      localDb.saveEntry({ ...pending, version: saved.version });
      localDb.clearPending(pending.date);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        warn('Conflict detected — your local version was kept.');
      }
      break;
    }
  }
}

export function toCipherEntry(entry: Entry): CipherEntry {
  return {
    date: entry.date,
    contentCt: entry.contentCt,
    foodCt: entry.foodCt,
    formatVersion: entry.formatVersion,
    version: entry.version,
  };
}
