import { DailyTasks } from '../components/DailyTasks.js';

export default function DailyTasksPage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Daily Tasks</h1>
      <DailyTasks source={{ listTasks: async () => [], createTask: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Track priorities, completion, deadlines and recurring tasks. Statistics calculated locally.
      </p>
    </div>
  );
}