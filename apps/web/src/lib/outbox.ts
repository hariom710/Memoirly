import { openDB } from 'idb';

export type OutboxStatus = 'pending' | 'conflicted';

export interface PendingWrite {
  date: string;
  /** Browser profiles are shared across accounts; every row is owner-scoped. */
  owner?: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  /** If-Match base version this write was built from. */
  version?: number;
  /** Absent means pending (rows written by older builds stay compatible). */
  status?: OutboxStatus;
  /** Server snapshot taken when the write was found to conflict. Ciphertext only. */
  serverContentCt?: string | null;
  serverFoodCt?: string | null;
  serverVersion?: number;
}

export interface ServerSnapshot {
  contentCt: string | null;
  foodCt: string | null;
  version: number;
}

/** pending -> conflicted. Keeps the local ciphertext untouched, only records the server side. */
export const markConflicted = (write: PendingWrite, server: ServerSnapshot): PendingWrite => ({
  ...write,
  status: 'conflicted',
  serverContentCt: server.contentCt,
  serverFoodCt: server.foodCt,
  serverVersion: server.version,
});

/** Only pending rows are retried automatically; conflicted rows wait for the user. */
export const rowsToFlush = (rows: PendingWrite[]): PendingWrite[] =>
  rows.filter((row) => row.status !== 'conflicted');

/** "Keep both": the server text is appended below the local text with a divider. */
export const CONFLICT_DIVIDER = '\n\n---\n\n';

export const mergeBoth = (mine: string, server: string): string => {
  if (!server) return mine;
  if (!mine) return server;
  return `${mine}${CONFLICT_DIVIDER}${server}`;
};

/** v2 uses an owner-scoped store. The legacy store is retained untouched for
 * backward compatibility but is never read or written, so no pending data is
 * deleted and no row can be flushed under the wrong account. */
const STORE = 'outbox-v2';
function open() {
  return openDB('memoirly', 2, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: ['owner', 'date'] });
      }
    },
  });
}

/** The active account. Set on login; only rows for this owner are flushed. */
let activeOwner: string | null = null;
export const setOutboxOwner = (owner: string | null): void => { activeOwner = owner; };

export const queueWrite = async (write: PendingWrite): Promise<void> => {
  await (await open()).put(STORE, { ...write, owner: activeOwner ?? write.owner });
};

/** Returns only rows belonging to the active account. Legacy rows written
 * before owner scoping are invisible once an account is active, so a shared
 * browser profile can never flush one account's ciphertext under another. */
export const pendingWrites = async (): Promise<PendingWrite[]> => {
  const rows: PendingWrite[] = await (await open()).getAll(STORE);
  if (!activeOwner) return rows;
  return rows.filter((row) => row.owner === activeOwner);
};

export const clearWrite = async (date: string): Promise<void> => {
  await (await open()).delete(STORE, [activeOwner ?? '', date]);
};
