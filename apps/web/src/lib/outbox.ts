import { openDB } from 'idb';

export type OutboxStatus = 'pending' | 'conflicted';

export interface PendingWrite {
  date: string;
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

function open() {
  return openDB('memoirly', 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('outbox')) {
        database.createObjectStore('outbox', { keyPath: 'date' });
      }
    },
  });
}

export const queueWrite = async (write: PendingWrite): Promise<void> => {
  await (await open()).put('outbox', write);
};

export const pendingWrites = async (): Promise<PendingWrite[]> =>
  (await open()).getAll('outbox');

export const clearWrite = async (date: string): Promise<void> => {
  await (await open()).delete('outbox', date);
};
