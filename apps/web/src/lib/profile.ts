import type { PrivateProfile } from '@memoirly/vault';
import type { LocalDataSource } from './data-source.js';
import { CONTENT_FORMAT } from './markdown.js';
import type { JournalSource } from './journal-source.js';
import { todayKey } from './date.js';

export interface ProfileSource {
  read(): Promise<PrivateProfile | null>;
  save(value: PrivateProfile): Promise<void>;
}

export const PROFILE_TAG = 'memoirly-private-profile';

export function localProfileSource(ds: LocalDataSource): ProfileSource {
  return { read: () => ds.readProfile(), save: (value) => ds.saveProfile(value) };
}

/** Server vaults use the existing encrypted journal-record path, tagged and hidden. */
export function serverProfileSource(source: JournalSource): ProfileSource {
  const read = async (): Promise<PrivateProfile | null> => {
    const entries = await source.listEntries();
    const record = entries.find((entry) => entry.tags?.includes(PROFILE_TAG));
    if (!record?.content) return null;
    try { return JSON.parse(record.content) as PrivateProfile; } catch { return null; }
  };
  const save = async (value: PrivateProfile) => {
    const input = {
      title: '', content: JSON.stringify(value), contentFormat: CONTENT_FORMAT, food: '',
      tags: [PROFILE_TAG], category: '', mood: '', favourite: false, pinned: false, attachments: [],
    };
    const entries = await source.listEntries();
    const existing = entries.find((entry) => entry.tags?.includes(PROFILE_TAG));
    if (existing) await source.updateEntry(existing.id, input);
    else await source.createEntry(todayKey(), input);
  };
  return { read, save };
}
