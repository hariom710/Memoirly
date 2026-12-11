import type { PrivateProfile } from '@memoirly/vault';
import type { LocalDataSource } from './data-source.js';
import { CONTENT_FORMAT } from './markdown.js';
import type { JournalSource } from './journal-source.js';
import { todayKey } from './date.js';

export interface ProfileSource {
  read(): Promise<PrivateProfile | null>;
  save(value: PrivateProfile): Promise<void>;
}

/**
 * Load a vault-scoped profile with a guard at every async boundary. A late read
 * or migration must never republish private state after lock/switch/logout.
 */
export async function loadScopedProfile(
  source: ProfileSource,
  hasExistingData: () => Promise<boolean>,
  publish: (profile: PrivateProfile | null) => void,
  isCurrent: () => boolean,
): Promise<PrivateProfile | null> {
  const existing = await source.read();
  if (!isCurrent()) return null;
  if (existing) { publish(existing); return existing; }

  // Older vaults are never forced through onboarding.
  if (await hasExistingData()) {
    if (!isCurrent()) return null;
    const migrated: PrivateProfile = { preferredName: '', interests: [], onboardingDone: true };
    await source.save(migrated);
    if (!isCurrent()) return null;
    publish(migrated);
    return migrated;
  }
  if (!isCurrent()) return null;
  publish(null);
  return null;
}

export const PROFILE_TAG = 'memoirly-private-profile';

/** Single identification rule for records that must never enter ordinary journal views. */
export function isPrivateProfileRecord(record: { tags?: string[] }): boolean {
  return Boolean(record.tags?.includes(PROFILE_TAG));
}

export function filterPrivateProfiles<T extends { tags?: string[] }>(records: T[]): T[] {
  return records.filter((record) => !isPrivateProfileRecord(record));
}

export function localProfileSource(ds: LocalDataSource): ProfileSource {
  return { read: () => ds.readProfile(), save: (value) => ds.saveProfile(value) };
}

/** Server vaults use the existing encrypted journal-record path, tagged and hidden. */
export function serverProfileSource(source: JournalSource): ProfileSource {
  const read = async (): Promise<PrivateProfile | null> => {
    const entries = source.listAllEntries ? await source.listAllEntries() : await source.listEntries();
    const record = entries.find((entry) => entry.tags?.includes(PROFILE_TAG));
    if (!record?.content) return null;
    try { return JSON.parse(record.content) as PrivateProfile; } catch { return null; }
  };
  const save = async (value: PrivateProfile) => {
    const input = {
      title: '', content: JSON.stringify(value), contentFormat: CONTENT_FORMAT, food: '',
      tags: [PROFILE_TAG], category: '', mood: '', favourite: false, pinned: false, attachments: [],
    };
    const entries = source.listAllEntries ? await source.listAllEntries() : await source.listEntries();
    const existing = entries.find((entry) => entry.tags?.includes(PROFILE_TAG));
    if (existing) await source.updateEntry(existing.id, input);
    else await source.createEntry(todayKey(), input);
  };
  return { read, save };
}
