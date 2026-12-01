import { LifeTimeline } from '../components/LifeTimeline.js';

export default function LifeTimelinePage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Life Timeline</h1>
      <LifeTimeline source={{ listTimelines: async () => [], createTimeline: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Log life events and milestones. History calculated locally.
      </p>
    </div>
  );
}