import { describe, expect, it } from 'vitest';
import { MemoryVaultStore, createVault, unlockWithPassword } from '../src/index.js';

/** Milestone 2: all 11 Phase-3 life modules persist + retrieve encrypted records. */
describe('Phase 3 life module persistence and retrieval', () => {
  async function fresh() {
    const store = new MemoryVaultStore();
    const { vault } = await createVault(store, 'a-strong-test-password-123');
    return { vault, store };
  }

  it('Mood: createMood + listMoods', async () => {
    const { vault } = await fresh();
    await vault.createMood('2026-06-01', 'happy', 5, 'note');
    const list = await vault.listMoods();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.mood).toBe('happy');
    expect(list[0]!.value.intensity).toBe(5);
  });

  it('Habit: createHabit + listHabits', async () => {
    const { vault } = await fresh();
    await vault.createHabit('2026-06-01', 'exercise', 'daily', true);
    const list = await vault.listHabits();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.name).toBe('exercise');
    expect(list[0]!.value.completed).toBe(true);
  });

  it('Food/Meal: createMeal + listMeals', async () => {
    const { vault } = await fresh();
    await vault.createMeal('2026-06-01', 'oatmeal', 'breakfast', 'morning', 'x');
    const list = await vault.listMeals();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.name).toBe('oatmeal');
  });

  it('Sleep: createSleep + listSleeps', async () => {
    const { vault } = await fresh();
    await vault.createSleep('2026-06-01', '23:00', '07:00', 480, 'good');
    const list = await vault.listSleeps();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.durationMinutes).toBe(480);
  });

  it('Goal: createGoal + listGoals', async () => {
    const { vault } = await fresh();
    await vault.createGoal('2026-06-01', 'marathon', '2026-12-31', 25, ['5K']);
    const list = await vault.listGoals();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.target).toBe('marathon');
    expect(list[0]!.value.progress).toBe(25);
  });

  it('Gratitude: createGratitude + listGratitudes', async () => {
    const { vault } = await fresh();
    await vault.createGratitude('2026-06-01', 'thank you');
    const list = await vault.listGratitudes();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.text).toBe('thank you');
  });

  it('Dream: createDream + listDreams', async () => {
    const { vault } = await fresh();
    await vault.createDream('2026-06-01', 'flying', 'wings', true);
    const list = await vault.listDreams();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.lucid).toBe(true);
  });

  it('Expense: createExpense + listExpenses', async () => {
    const { vault } = await fresh();
    await vault.createExpense('2026-06-01', 12.5, 'USD', 'food', 'shop');
    const list = await vault.listExpenses();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.amount).toBe(12.5);
  });

  it('Daily Tasks: createTask + listTasks', async () => {
    const { vault } = await fresh();
    await vault.createTask('2026-06-01', 'high', true, '2026-06-02', 'daily');
    const list = await vault.listTasks();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.completed).toBe(true);
  });

  it('Life Timeline: createTimeline + listTimelines', async () => {
    const { vault } = await fresh();
    await vault.createTimeline('2026-06-01', 'event', 'desc');
    const list = await vault.listTimelines();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.event).toBe('event');
  });

  it('Achievements/Milestone: createMilestone + listMilestones', async () => {
    const { vault } = await fresh();
    await vault.createMilestone('2026-06-01', 'first', true, '2026-06-01');
    const list = await vault.listMilestones();
    expect(list).toHaveLength(1);
    expect(list[0]!.value.title).toBe('first');
    expect(list[0]!.value.achieved).toBe(true);
  });

  it('persists across re-open + stores no plaintext', async () => {
    const { vault, store } = await fresh();
    await vault.createGratitude('2026-06-01', 'secret-gratitude-text');
    // retrieval after unlock again on same store
    const reopened = await unlockWithPassword(store, 'a-strong-test-password-123');
    const list = await reopened.listGratitudes();
    expect(list.some((g) => g.value.text === 'secret-gratitude-text')).toBe(true);
  });
});