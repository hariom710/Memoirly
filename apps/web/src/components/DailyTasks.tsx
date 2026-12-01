import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { TaskValue } from '@memoirly/vault';

/** Daily tasks: shows tasks with priorities, deadlines and recurrence. */
export function DailyTasks({ source }: { source: { listTasks: () => Promise<TaskValue[]>; createTask: (date: string, priority?: string, completed?: boolean, deadline?: string, recurrence?: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [tasks, setTasks] = useState<TaskValue[]>([]);
  const [form, setForm] = useState<{ date: string; priority?: string; completed?: boolean; deadline?: string; recurrence?: string }>({ date: new Date().toISOString().slice(0, 10) });

  useEffect(() => {
    source.listTasks().then(setTasks).catch((error) => setMessage(String(error)));
  }, [source]);

  const createTask = async () => {
    try {
      setMessage('Saving…');
      await source.createTask(form.date ?? new Date().toISOString().slice(0, 10), form.priority, form.completed, form.deadline, form.recurrence);
      setMessage('Task saved.');
      setForm({ date: new Date().toISOString().slice(0, 10) });
      const newTask: TaskValue = {
        date: form.date ?? new Date().toISOString().slice(0, 10),
        priority: form.priority,
        completed: form.completed,
        deadline: form.deadline,
        recurrence: form.recurrence,
        createdAt: new Date().toISOString(),
      };
      setTasks(prev => [...prev, newTask]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Add task</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="priority">Priority</Label>
          <Input id="priority" value={form.priority ?? ''} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
          <Input id="deadline" type="date" value={form.deadline ?? ''} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          <Label htmlFor="completed">Completed</Label>
          <Input id="completed" type="checkbox" checked={form.completed ?? false} onChange={(e) => setForm({ ...form, completed: e.target.checked })} />
          <Label htmlFor="recurrence">Recurrence</Label>
          <Input id="recurrence" type="text" placeholder="e.g. daily/weekly" value={form.recurrence ?? ''} onChange={(e) => setForm({ ...form, recurrence: e.target.value })} />
        </div>
        <Button onClick={createTask}>{form.priority ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Task list</h3>
        {tasks.length === 0 && <p className="text-sm text-muted">No tasks yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {tasks.map((t) => (
            <div key={t.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{t.priority || '—'}</span>
              <span className="text-xs text-muted">{t.date}</span>
              {t.deadline && <span className="text-muted"> due {t.deadline}</span>}
              {t.completed && <span className="text-success">✓</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}