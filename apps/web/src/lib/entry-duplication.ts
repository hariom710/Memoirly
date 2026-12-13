import type { SessionKeys } from '@memoirly/crypto';
import { encryptString } from './crypto-client.js';
import type { JournalSource } from './journal-source.js';
import { copyAttachmentsToDate } from './attachments.js';

export interface DuplicateDiaryEntryOptions {
  source: JournalSource | null;
  keys: SessionKeys | null;
  fromDate: string;
  toDate: string;
  content: string;
  food: string;
  formatVersion: number;
  /** Reads the destination entry; must resolve to null when it does not exist. */
  fetchEntry: (date: string) => Promise<unknown>;
  writeEntry: (date: string, payload: unknown) => Promise<unknown>;
  deleteEntry: (date: string) => Promise<unknown>;
}

/**
 * Creates a new encrypted entry at the destination date and gives it independent
 * attachment records. A failed copy rolls the entry back so no half-duplicate and
 * no orphan chunks survive. The original entry is never modified.
 */
export async function duplicateDiaryEntry(options: DuplicateDiaryEntryOptions): Promise<{
  payload: { contentCt: string; foodCt: string | null; formatVersion: number };
  copiedAttachmentIds: string[];
}> {
  const { source, keys, fromDate, toDate, content, food, formatVersion, fetchEntry, writeEntry } = options;
  if (!keys || !source) throw new Error('Vault is locked');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(toDate)) throw new Error('Enter a valid date (YYYY-MM-DD)');
  if (toDate === fromDate) throw new Error('Cannot duplicate an entry to the same date');
  if (await fetchEntry(toDate)) throw new Error('There is already an entry for that date');

  const payload = {
    contentCt: await encryptString(keys.content, content),
    foodCt: food ? await encryptString(keys.food, food) : null,
    formatVersion,
  };
  await writeEntry(toDate, payload);

  let copiedAttachmentIds: string[] = [];
  try {
    copiedAttachmentIds = await copyAttachmentsToDate(source, fromDate, toDate);
  } catch (cause) {
    await options.deleteEntry(toDate).catch(() => {});
    throw cause;
  }
  return { payload, copiedAttachmentIds };
}
