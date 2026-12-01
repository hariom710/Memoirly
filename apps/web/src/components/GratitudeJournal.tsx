import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { GratitudeValue } from '@memoirly/vault';

/** Gratitude journal: shows gratitude entries with text and date. */
export function GratitudeJournal({ source }: { source: { listGratitudes: () => Promise<GratitudeValue[]>; createGratitude: (date: string, text: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [gratitudes, setGratitudes] = useState<GratitudeValue[]>([]);
  const [form, setForm] = useState<{ text: string }>({ text: '' });

  useEffect(() => {
    source.listGratitudes().then(setGratitudes).catch((error) => setMessage(String(error)));
  }, [source]);

  const createGratitude = async () => {
    if (!form.text) return;
    try {
      setMessage('Saving…');
      await source.createGratitude(new Date().toISOString().slice(0, 10), form.text);
      setMessage('Gratitude saved.');
      setForm({ text: '' });
      const newGratitude: GratitudeValue = {
        date: new Date().toISOString().slice(0, 10),
        text: form.text,
        createdAt: new Date().toISOString(),
      };
      setGratitudes(prev => [...prev, newGratitude]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log gratitude</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="gratitude">Gratitude</Label>
          <Input id="gratitude" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
        </div>
        <Button onClick={createGratitude}>{form.text ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Gratitude history</h3>
        {gratitudes.length === 0 && <p className="text-sm text-muted">No gratitude entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {gratitudes.map((g) => (
            <div key={g.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{g.text}</span>
              <span className="text-xs text-muted">{g.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}