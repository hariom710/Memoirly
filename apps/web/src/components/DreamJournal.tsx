import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { DreamValue } from '@memoirly/vault';

/** Dream journal: shows dream entries with recall, fragments and lucidity. */
export function DreamJournal({ source }: { source: { listDreams: () => Promise<DreamValue[]>; createDream: (date: string, recall?: string, fragments?: string, lucid?: boolean) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [dreams, setDreams] = useState<DreamValue[]>([]);
  const [form, setForm] = useState<{ date: string; recall?: string; fragments?: string; lucid?: boolean }>({ date: new Date().toISOString().slice(0, 10) });

  useEffect(() => {
    source.listDreams().then(setDreams).catch((error) => setMessage(String(error)));
  }, [source]);

  const createDream = async () => {
    try {
      setMessage('Saving…');
      await source.createDream(form.date ?? new Date().toISOString().slice(0, 10), form.recall, form.fragments, form.lucid);
      setMessage('Dream saved.');
      setForm({ date: new Date().toISOString().slice(0, 10) });
      const newDream: DreamValue = {
        date: new Date().toISOString().slice(0, 10),
        recall: form.recall,
        fragments: form.fragments,
        lucid: form.lucid,
        createdAt: new Date().toISOString(),
      };
      setDreams(prev => [...prev, newDream]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log a dream</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="recall">Recall</Label>
          <Input id="recall" value={form.recall ?? ''} onChange={(e) => setForm({ ...form, recall: e.target.value })} />
          <Input id="fragments" type="text" placeholder="Fragments" value={form.fragments ?? ''} onChange={(e) => setForm({ ...form, fragments: e.target.value })} />
          <Label htmlFor="lucid">Lucid</Label>
          <Input id="lucid" type="checkbox" checked={form.lucid ?? false} onChange={(e) => setForm({ ...form, lucid: e.target.checked })} />
        </div>
        <Button onClick={createDream}>{form.recall ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Dream history</h3>
        {dreams.length === 0 && <p className="text-sm text-muted">No dream entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {dreams.map((d) => (
            <div key={d.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">Lucid: {d.lucid ? 'Yes' : 'No'}</span>
              <span className="text-xs text-muted">{d.date}</span>
              {d.recall && <span className="truncate max-w-40">…{d.recall.slice(0, 40)}</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}