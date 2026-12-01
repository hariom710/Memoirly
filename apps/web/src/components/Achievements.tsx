import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { MilestoneValue } from '@memoirly/vault';

/** Achievements: shows milestones with achievement status. */
export function Achievements({ source }: { source: { listMilestones: () => Promise<MilestoneValue[]>; createMilestone: (title: string, achieved?: boolean, achievedAt?: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [milestones, setMilestones] = useState<MilestoneValue[]>([]);
  const [form, setForm] = useState<{ title: string; achieved?: boolean; achievedAt?: string }>({ title: '' });

  useEffect(() => {
    source.listMilestones().then(setMilestones).catch((error) => setMessage(String(error)));
  }, [source]);

  const createMilestone = async () => {
    if (!form.title) return;
    try {
      setMessage('Saving…');
      // Use today's date as default; the vault method prepends it.
      await source.createMilestone(form.title, form.achieved, form.achievedAt);
      setMessage('Achievement saved.');
      setForm({ title: '' });
      const newMilestone: MilestoneValue = {
        date: new Date().toISOString().slice(0, 10),
        title: form.title,
        achieved: form.achieved,
        achievedAt: form.achievedAt,
        createdAt: new Date().toISOString(),
      };
      setMilestones(prev => [...prev, newMilestone]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log achievement</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="title">Achievement title</Label>
          <Input id="title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Label htmlFor="achieved">Achieved</Label>
          <Input id="achieved" type="checkbox" checked={form.achieved ?? false} onChange={(e) => setForm({ ...form, achieved: e.target.checked })} />
          <Label htmlFor="achievedAt">Achieved date</Label>
          <Input id="achievedAt" type="date" value={form.achievedAt ?? ''} onChange={(e) => setForm({ ...form, achievedAt: e.target.value })} />
        </div>
        <Button onClick={createMilestone}>{form.title ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Achievements</h3>
        {milestones.length === 0 && <p className="text-sm text-muted">No achievements yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {milestones.map((m) => (
            <div key={m.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{m.title}</span>
              {m.achieved && <span className="text-success">✓ achieved</span>}
              {!m.achieved && <span className="text-muted">pending</span>}
              <span className="text-xs text-muted">{m.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}