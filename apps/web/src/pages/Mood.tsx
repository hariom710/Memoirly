import { useEffect } from 'react';
import { useSession } from '../lib/session.js';
import { MoodTracker } from '../components/MoodTracker.js';

export default function MoodPage() {
  const { keys } = useSession();

  useEffect(() => {
    if (!keys) return;
  }, [keys]);

  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Mood Tracker</h1>
      <MoodTracker source={{ listMoods: async () => [], createMood: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Log your daily mood with intensity and notes. History and trends are calculated locally.
      </p>
    </div>
  );
}