import { DreamJournal } from '../components/DreamJournal.js';

export default function DreamPage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Dream Journal</h1>
      <DreamJournal source={{ listDreams: async () => [], createDream: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Log your dreams with recall, fragments and lucidity status. Statistics calculated locally.
      </p>
    </div>
  );
}