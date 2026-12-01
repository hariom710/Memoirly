import { useEffect, useState } from 'react';
import type { MoodValue } from '@memoirly/vault';
import { Card, Label, Input, Button } from './ui.js';

/** Mood display: simple card showing the last few entries. */
export function MoodTracker({ source }: { source: { listMoods: () => Promise<MoodValue[]>; createMood: (date: string, mood: string, intensity?: number, notes?: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [moods, setMoods] = useState<MoodValue[]>([]);
  const [form, setForm] = useState<{ date: string; mood: string; intensity?: number; notes?: string }>({ date: new Date().toISOString().slice(0, 10), mood: '' });

  useEffect(() => {
    source.listMoods().then(setMoods).catch((error) => setMessage(String(error)));
  }, [source]);

  const createMood = async () => {
    if (!form.mood) return;
    try {
      setMessage('Saving…');
      await source.createMood(form.date ?? '', form.mood, form.intensity, form.notes);
      setMessage('Mood saved.');
      setForm({ date: new Date().toISOString().slice(0, 10), mood: '' });
      setMoods(prev => [ ...prev, { date: form.date ?? new Date().toISOString().slice(0, 10), mood: form.mood, intensity: form.intensity, notes: form.notes, createdAt: new Date().toISOString() } ]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log your mood</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="mood">Mood</Label>
          <Input id="mood" value={form.mood} onChange={(e) => setForm({ ...form, mood: e.target.value })} />
          <Input id="intensity" type="number" min={1} max={5} value={form.intensity ?? ''} onChange={(e) => setForm({ ...form, intensity: e.target.valueAsNumber })} />
          <Label htmlFor="notes">Notes</Label>
          <Input id="notes" value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <Button onClick={createMood}>{form.mood ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Mood history</h3>
        {moods.length === 0 && <p className="text-sm text-muted">No mood entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {moods.map((m) => (
            <div key={m.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{m.mood}</span>
              {m.intensity !== undefined && <span className="text-muted">×{m.intensity}</span>}
              <span className="text-xs text-muted">{m.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}