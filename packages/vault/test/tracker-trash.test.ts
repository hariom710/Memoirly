import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, type Vault } from '../src/index.js';

const PASSWORD = 'tracker-trash-test-password-123';

async function unlocked(): Promise<Vault> {
  const made = await createVault(new MemoryVaultStore(), PASSWORD);
  return made.vault;
}

const KINDS = [
  'mood', 'habit', 'meal', 'sleep', 'goal', 'gratitude',
  'dream', 'expense', 'task', 'milestone', 'timeline',
] as const;

/** Create one record of every tracker kind using the vault's public writers. */
async function createOne(vault: Vault, kind: (typeof KINDS)[number], date: string): Promise<string> {
  switch (kind) {
    case 'mood': return (await vault.createMood(date, 'calm')).id;
    case 'habit': return (await vault.createHabit(date, 'walk')).id;
    case 'meal': return (await vault.createMeal(date, 'lunch')).id;
    case 'sleep': return (await vault.createSleep(date, '22:00', '06:00', 480)).id;
    case 'goal': return (await vault.createGoal(date, 'run', '2026-07-01')).id;
    case 'gratitude': return (await vault.createGratitude(date, 'sunshine')).id;
    case 'dream': return (await vault.createDream(date, 'flying')).id;
    case 'expense': return (await vault.createExpense(date, 10, 'USD')).id;
    case 'task': return (await vault.createTask(date, 'high')).id;
    case 'milestone': return (await vault.createMilestone(date, 'graduated')).id;
    case 'timeline': return (await vault.createTimeline(date, 'moved')).id;
  }
}

describe('tracker soft-delete (one shared encrypted mechanism)', () => {
  it('soft-deletes and restores all 11 tracker kinds preserving id and value', async () => {
    const vault = await unlocked();
    for (const kind of KINDS) {
      const id = await createOne(vault, kind, '2026-06-01');
      const trashId = await vault.moveTrackerToTrash(id, kind);
      expect(await vault.listTrackerValues(kind)).toHaveLength(0);
      const rows = await vault.listTrackerTrash();
      const row = rows.find((r) => r.id === trashId)!;
      expect(row.trackerId).toBe(id);
      expect(row.trackerKind).toBe(kind);
      expect(row.value).toBeTruthy();
      const restored = await vault.restoreTrackerFromTrash(trashId);
      expect(restored.id).toBe(id);
      expect(restored.kind).toBe(kind);
      const active = await vault.listTrackerValues<{ date?: string }>(kind);
      expect(active).toHaveLength(1);
      expect(active[0]!.value.date).toBe('2026-06-01');
    }
  });

  it('never overwrites a newer record with the same id during restore', async () => {
    const vault = await unlocked();
    const id = await createOne(vault, 'mood', '2026-06-01');
    const trashId = await vault.moveTrackerToTrash(id, 'mood');
    // A newer record with the same id now exists (simulated concurrent write).
    await (vault as unknown as { putV2(id: string, kind: string, value: unknown): Promise<void> }).putV2(id, 'mood', { date: '2026-06-02', mood: 'newer' });
    await expect(vault.restoreTrackerFromTrash(trashId)).rejects.toThrow(/already exists/);
    const active = await vault.listTrackerValues<{ date?: string }>('mood');
    expect(active[0]!.value.date).toBe('2026-06-02');
    expect(await vault.listTrackerTrash()).toHaveLength(1);
  });

  it('permanently deletes trash without affecting active records', async () => {
    const vault = await unlocked();
    const id = await createOne(vault, 'habit', '2026-06-01');
    const trashId = await vault.moveTrackerToTrash(id, 'habit');
    await vault.permanentlyDeleteTrackerTrash(trashId);
    expect(await vault.listTrackerTrash()).toHaveLength(0);
    expect(await vault.listTrackerValues('habit')).toHaveLength(0);
  });

  it('soft-deleted tracker records stay ciphertext-only in backups and audit cleanly', async () => {
    const vault = await unlocked();
    const id = await createOne(vault, 'goal', '2026-06-01');
    await vault.moveTrackerToTrash(id, 'goal');
    const backup = await vault.exportBackup();
    expect(backup).not.toContain('run'); // private value never in plaintext
    expect(backup).not.toContain('2026-06-01');
    const audit = await vault.audit();
    expect(audit.ok).toBe(true);
  });
});
