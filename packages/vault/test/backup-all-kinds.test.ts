import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, importBackup, parseBackup, unlockWithPassword } from '../src/index.js';

const PASSWORD = 'a-strong-test-password-123';

describe('encrypted backup round-trip for all Phase 3/4 kinds', () => {
  it('restores trackers, capsules, collections, journal + trash without plaintext', async () => {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, PASSWORD);
    const entry = await vault.createEntry('2026-06-01', { title: 'original', content: 'body', food: '' });
    await vault.saveProfile({ preferredName: 'Asha', interests: ['journal'], onboardingDone: true });
    await vault.createMood('2026-06-01', 'happy');
    await vault.createHabit('2026-06-01', 'run', 'daily', true);
    await vault.createMeal('2026-06-01', 'oatmeal');
    await vault.createSleep('2026-06-01', '23:00', '07:00', 480);
    await vault.createGoal('2026-06-01', 'marathon', '2026-12-31', 100);
    await vault.createGratitude('2026-06-01', 'thank you');
    await vault.createDream('2026-06-01', 'flying');
    await vault.createExpense('2026-06-01', 12.5, 'USD');
    await vault.createTask('2026-06-01', 'high', true);
    await vault.createMilestone('2026-06-01', 'first', true);
    await vault.createTimeline('2026-06-01', 'event');
    const capsule = await vault.createTimeCapsule('2026-06-01', { title: 'cap', content: 'letter', openingDate: '2999-01-01' });
    const collection = await vault.createCollection('2026-06-01', { title: 'col', entryIds: [entry.id!] });
    await vault.moveToTrash(capsule.id!);
    const text = await vault.exportBackup();
    expect(text).not.toContain('letter');
    expect(text).not.toContain('thank you');

    const targetStore = new MemoryVaultStore();
    const target = (await createVault(targetStore, PASSWORD)).vault;
    await importBackup(parseBackup(text, 512 * 1024 * 1024), target, PASSWORD);
    expect((await target.listEntries()).some((e) => e.id === entry.id)).toBe(true);
    expect((await target.listMoods()).length).toBe(1);
    expect((await target.listHabits()).length).toBe(1);
    expect((await target.listMeals()).length).toBe(1);
    expect((await target.listSleeps()).length).toBe(1);
    expect((await target.listGoals()).length).toBe(1);
    expect((await target.listGratitudes()).length).toBe(1);
    expect((await target.listDreams()).length).toBe(1);
    expect((await target.listExpenses()).length).toBe(1);
    expect((await target.listTasks()).length).toBe(1);
    expect((await target.listMilestones()).length).toBe(1);
    expect((await target.listTimelines()).length).toBe(1);
    expect((await target.listCollections()).some((c) => c.id === collection.id)).toBe(true);
    expect(await target.readProfile()).toMatchObject({ preferredName: 'Asha', interests: ['journal'] });
    const trash = await target.listTrash();
    expect(trash.some((t) => t.entry.id === capsule.id)).toBe(true);
    await target.restoreFromTrash(trash.find((t) => t.entry.id === capsule.id)!.id);
    expect((await target.listTimeCapsules()).some((c) => c.id === capsule.id)).toBe(true);
    // re-open still works
    const reopened = await unlockWithPassword(targetStore, PASSWORD);
    expect((await reopened.listEntries()).length).toBe(1);
  });
});
