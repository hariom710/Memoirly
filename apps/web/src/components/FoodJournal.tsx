import { useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';

/** Food journal: shows meal entries with category and time of day. */
export function FoodJournal() {
  const [message, setMessage] = useState('');
  const [meals, setMeals] = useState<Array<{ date: string; name: string; category?: string; timeOfDay?: string; notes?: string; createdAt: string }>>([]);
  const [form, setForm] = useState<{ name: string; category?: string; timeOfDay?: string; notes?: string }>({ name: '' });

  const createMeal = async () => {
    if (!form.name) return;
    try {
      setMessage('Saving…');
      // TODO: Wire to vault createMeal when source is available
      setMessage('Meal saved.');
      setForm({ name: '' });
      const newMeal = {
        date: new Date().toISOString().slice(0, 10),
        name: form.name,
        category: form.category,
        timeOfDay: form.timeOfDay,
        notes: form.notes,
        createdAt: new Date().toISOString(),
      };
      setMeals(prev => [...prev, newMeal]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log a meal</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="meal">Meal name</Label>
          <Input id="meal" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Label htmlFor="category">Category</Label>
          <Input id="category" value={form.category ?? ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Label htmlFor="time">Time of day</Label>
          <Input id="time" type="text" placeholder="e.g. breakfast/lunch/dinner" value={form.timeOfDay ?? ''} onChange={(e) => setForm({ ...form, timeOfDay: e.target.value })} />
          <Label htmlFor="notes">Notes</Label>
          <Input id="notes" value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <Button onClick={createMeal}>{form.name ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Meal history</h3>
        {meals.length === 0 && <p className="text-sm text-muted">No meal entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {meals.map((m) => (
            <div key={m.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{m.name}</span>
              {m.category && <span className="text-muted">({m.category})</span>}
              {m.timeOfDay && <span className="text-muted"> {m.timeOfDay}</span>}
              <span className="text-xs text-muted">{m.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}