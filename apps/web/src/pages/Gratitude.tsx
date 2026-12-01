import { GratitudeJournal } from '../components/GratitudeJournal.js';

export default function GratitudePage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Gratitude Journal</h1>
      <GratitudeJournal source={{ listGratitudes: async () => [], createGratitude: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Log things you're grateful for. History and trends calculated locally.
      </p>
    </div>
  );
}