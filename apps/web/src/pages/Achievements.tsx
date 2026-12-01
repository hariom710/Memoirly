import { Achievements } from '../components/Achievements.js';

export default function AchievementsPage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Personal Achievements</h1>
      <Achievements source={{ listMilestones: async () => [], createMilestone: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Log personal achievements and milestones. Statistics calculated locally.
      </p>
    </div>
  );
}