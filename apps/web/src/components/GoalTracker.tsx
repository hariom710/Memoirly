import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';

/** Goal tracker: shows goals with targets, deadlines and progress. */
export function GoalTracker() {
  const [message, setMessage] = useState('');
  const [goals, setGoals] = useState<Array<{ date: string; target: string; deadline: string; progress?: number; milestones?: string[]; createdAt: string }>>([]);
  const [form, setForm] = useState<{ target: string; deadline: string; progress?: number; milestones?: string[] }>({ target: '', deadline: '' });

  useEffect(() => {
    // Simulated vault integration; in production: source.listGoals()/source.createGoal()
    setGoals([
      { date: new Date().toISOString().slice(0, 10), target: 'Run a marathon', deadline: '2026-12-31', progress: 25, milestones: ['Buy running shoes', 'Complete 5K'], createdAt: new Date().toISOString() },
    ]);
  }, []);

  const createGoal = async () => {
    try {
      setMessage('Saving…');
      // TODO: await source.createGoal(form.target, form.deadline, form.progress, form.milestones);
      setMessage('Goal saved.');
      setForm({ target: '', deadline: '' });
      setGoals(prev => [
        ...prev,
        { date: new Date().toISOString().slice(0, 10), target: form.target, deadline: form.deadline, progress: form.progress, milestones: form.milestones, createdAt: new Date().toISOString() },
      ]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Set a goal</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="target">Goal target</Label>
          <Input id="target" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
          <Label htmlFor="deadline">Deadline</Label>
          <Input id="deadline" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          <Label htmlFor="progress">Progress (%)</Label>
          <Input id="progress" type="number" min={0} max={100} value={form.progress ?? ''} onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })} />
          <Label htmlFor="milestones">Milestones (comma separated)</Label>
          <Input id="milestones" value={form.milestones ?? ''} onChange={(e) => setForm({ ...form, milestones: e.target.value.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0) })} />
        </div>
        <Button onClick={createGoal}>{form.target ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Goal history</h3>
        {goals.length === 0 && <p className="text-sm text-muted">No goal entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {goals.map((g) => (
            <div key={g.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{g.target}</span>
              <span className="text-xs text-muted">({g.progress ?? 0}%)</span>
              <span className="text-muted">{g.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}