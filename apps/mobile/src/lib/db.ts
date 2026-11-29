import * as SQLite from 'expo-sqlite';

export interface CipherEntry {
  date: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  version: number;
}

const database = SQLite.openDatabaseSync('memoirly.db');

database.execSync(`
  CREATE TABLE IF NOT EXISTS entries (
    date TEXT PRIMARY KEY, content_ct TEXT NOT NULL, food_ct TEXT,
    format_version INTEGER NOT NULL, version INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS outbox (
    date TEXT PRIMARY KEY, content_ct TEXT NOT NULL, food_ct TEXT,
    format_version INTEGER NOT NULL, version INTEGER NOT NULL
  );
`);

/** Only ciphertext is ever written here — never plaintext or key material. */
export const localDb = {
  entry: (date: string) =>
    database.getFirstSync<CipherEntry>(
      'SELECT date, content_ct AS contentCt, food_ct AS foodCt, format_version AS formatVersion, version FROM entries WHERE date = ?',
      date,
    ) ?? null,
  saveEntry: (entry: CipherEntry) =>
    database.runSync(
      'INSERT INTO entries (date, content_ct, food_ct, format_version, version) VALUES (?, ?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET content_ct=excluded.content_ct, food_ct=excluded.food_ct, format_version=excluded.format_version, version=excluded.version',
      entry.date,
      entry.contentCt,
      entry.foodCt,
      entry.formatVersion,
      entry.version,
    ),
  queue: (entry: CipherEntry) =>
    database.runSync(
      'INSERT INTO outbox (date, content_ct, food_ct, format_version, version) VALUES (?, ?, ?, ?, ?) ON CONFLICT(date) DO UPDATE SET content_ct=excluded.content_ct, food_ct=excluded.food_ct, format_version=excluded.format_version, version=excluded.version',
      entry.date,
      entry.contentCt,
      entry.foodCt,
      entry.formatVersion,
      entry.version,
    ),
  pending: () =>
    database.getAllSync<CipherEntry>(
      'SELECT date, content_ct AS contentCt, food_ct AS foodCt, format_version AS formatVersion, version FROM outbox',
    ),
  clearPending: (date: string) => database.runSync('DELETE FROM outbox WHERE date = ?', date),
};
