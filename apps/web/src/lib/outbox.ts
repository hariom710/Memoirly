import { openDB } from 'idb';

export interface PendingWrite {
  date: string;
  contentCt: string;
  foodCt: string | null;
  formatVersion: number;
  version?: number;
}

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
