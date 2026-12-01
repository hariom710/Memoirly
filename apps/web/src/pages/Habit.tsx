import { useEffect } from 'react';
import { HabitTracker } from '../components/HabitTracker.js';

export default function HabitPage() {
  useEffect(() => {
    // habit tracker loads data via the source prop
  }, []);

  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Habit Tracker</h1>
      <HabitTracker source={{ listHabits: async () => [], createHabit: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Track custom habits with recurring schedules, completion status and history.
      </p>
    </div>
  );
}