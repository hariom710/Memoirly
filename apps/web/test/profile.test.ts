/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for journal sources */
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore } from '@memoirly/vault';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LocalDataSource } from '../src/lib/data-source.js';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import { filterPrivateProfiles, loadScopedProfile, localProfileSource, serverProfileSource } from '../src/lib/profile.js';
import { getProfileName, setProfileName } from '../src/lib/profile-cache.js';

beforeAll(() => setDefaultCryptoProvider(createWebProvider()));

describe('private profile sources', () => {
  it('stores local profile inside the encrypted vault and clears with the lock', async () => {
    const store = new MemoryVaultStore();
    (store as any).wipe = async () => {};
    const ds = new LocalDataSource(store as any);
    await ds.create('profile-test-password-123');
    const source = localProfileSource(ds);
    expect(await source.read()).toBeNull();
    await source.save({ preferredName: 'Asha', interests: ['journal'], onboardingDone: true });
    expect(await source.read()).toMatchObject({ preferredName: 'Asha', onboardingDone: true });
    ds.forceLock();
    expect(() => ds.readProfile()).toThrow(/locked/i);
  });

  it('uses one hidden encrypted journal record in server mode', async () => {
    const entries: any[] = [];
    const source = {
      listEntries: async () => entries,
      createEntry: async (_date: string, input: any) => {
        const record = { id: 'profile-entry', tags: input.tags, content: input.content };
        entries.push(record);
        return record;
      },
      updateEntry: async (id: string, patch: any) => {
        const record = entries.find((item) => item.id === id);
        Object.assign(record, { tags: patch.tags, content: patch.content });
        return record;
      },
    } as any;
    const profile = serverProfileSource(source);
    await profile.save({ preferredName: 'Riya', interests: ['mood'], onboardingDone: true });
    expect(entries).toHaveLength(1);
    expect(await profile.read()).toMatchObject({ preferredName: 'Riya', interests: ['mood'] });
    await profile.save({ preferredName: 'Riya K', interests: [], onboardingDone: true });
    expect(entries).toHaveLength(1);
    expect(await profile.read()).toMatchObject({ preferredName: 'Riya K' });
  });

  it('excludes private profile records from ordinary journal consumers', () => {
    const records = [
      { title: 'Real entry', tags: ['journal'] },
      { title: 'Profile', tags: ['memoirly-private-profile'] },
    ];
    expect(filterPrivateProfiles(records)).toEqual([records[0]]);
  });

  it('does not publish a profile whose read resolves after a lock or switch', async () => {
    let current = true;
    const publish = vi.fn();
    const source = {
      read: async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { preferredName: 'Late Name', interests: [], onboardingDone: true };
      },
      save: async () => {},
    };
    const pending = loadScopedProfile(source, async () => false, publish, () => current);
    current = false;
    expect(await pending).toBeNull();
    expect(publish).not.toHaveBeenCalled();
  });

  it('clears the greeting name on lock, logout and vault switch', () => {
    setProfileName('Asha');
    expect(getProfileName()).toBe('Asha');
    announceSecurityReset();
    expect(getProfileName()).toBe('');
  });
});
