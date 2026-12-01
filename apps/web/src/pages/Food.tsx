import { FoodJournal } from '../components/FoodJournal.js';

export default function FoodPage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Food Journal</h1>
      <FoodJournal />
      <p className="text-sm text-muted mt-4">
        Track meals with categories, times of day and notes. Nutrition info calculated locally.
      </p>
    </div>
  );
}