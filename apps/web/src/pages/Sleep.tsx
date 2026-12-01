import { SleepTracker } from '../components/SleepTracker.js';

export default function SleepPage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Sleep Tracker</h1>
      <SleepTracker />
      <p className="text-sm text-muted mt-4">
        Track bedtime, wake time, duration and quality. Sleep statistics calculated locally.
      </p>
    </div>
  );
}