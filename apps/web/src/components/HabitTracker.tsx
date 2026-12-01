import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { HabitValue } from '@memoirly/vault';

/** Habit tracker: shows habit entries with recurrence and completion status. */
export function HabitTracker({ source }: { source: { listHabits: () => Promise<HabitValue[]>; createHabit: (name: string, recurrence?: string, completed?: boolean) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [habits, setHabits] = useState<HabitValue[]>([]);
  const [form, setForm] = useState<{ name: string; recurrence?: string; completed?: boolean }>({ name: '' });

  useEffect(() => {
    source.listHabits().then(setHabits).catch((error) => setMessage(String(error)));
  }, [source]);

  const createHabit = async () => {
    if (!form.name) return;
    try {
      setMessage('Saving…');
      await source.createHabit(form.name, form.recurrence, form.completed);
      setMessage('Habit saved.');
      setForm({ name: '' });
      const newHabit: HabitValue = {
        date: new Date().toISOString().slice(0, 10),
        name: form.name,
        recurrence: form.recurrence,
        completed: form.completed,
        createdAt: new Date().toISOString(),
      };
      setHabits(prev => [...prev, newHabit]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Track a habit</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="habit">Habit name</Label>
          <Input id="habit" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input id="recurrence" type="text" placeholder="e.g. daily/weekly" value={form.recurrence ?? ''} onChange={(e) => setForm({ ...form, recurrence: e.target.value })} />
          <Label htmlFor="completed">Completed</Label>
          <Input id="completed" type="checkbox" checked={form.completed ?? false} onChange={(e) => setForm({ ...form, completed: e.target.checked })} />
        </div>
        <Button onClick={createHabit}>{form.name ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Habit history</h3>
        {habits.length === 0 && <p className="text-sm text-muted">No habit entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {habits.map((h) => (
            <div key={h.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{h.name}</span>
              {h.recurrence && <span className="text-muted">×{h.recurrence}</span>}
              <span className="text-xs text-muted">{h.date}</span>
              {h.completed && <span className="text-success">✓ completed</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}