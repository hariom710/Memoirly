import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { TimelineValue } from '@memoirly/vault';

/** Life timeline: shows timeline events with descriptions. */
export function LifeTimeline({ source }: { source: { listTimelines: () => Promise<TimelineValue[]>; createTimeline: (date: string, event: string, description?: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [timelines, setTimelines] = useState<TimelineValue[]>([]);
  const [form, setForm] = useState<{ date: string; event: string; description?: string }>({ date: new Date().toISOString().slice(0, 10), event: '' });

  useEffect(() => {
    source.listTimelines().then(setTimelines).catch((error) => setMessage(String(error)));
  }, [source]);

  const createTimeline = async () => {
    if (!form.event) return;
    try {
      setMessage('Saving…');
      await source.createTimeline(form.date, form.event, form.description ?? '');
      setMessage('Timeline event saved.');
      setForm({ date: new Date().toISOString().slice(0, 10), event: '' });
      const newTimeline: TimelineValue = {
        date: new Date().toISOString().slice(0, 10),
        event: form.event,
        description: form.description,
        createdAt: new Date().toISOString(),
      };
      setTimelines(prev => [...prev, newTimeline]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Add life event</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="event">Event</Label>
          <Input id="event" value={form.event} onChange={(e) => setForm({ ...form, event: e.target.value })} />
          <Label htmlFor="description">Description</Label>
          <Input id="description" value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <Button onClick={createTimeline}>{form.event ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Life timeline</h3>
        {timelines.length === 0 && <p className="text-sm text-muted">No timeline events yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {timelines.map((t) => (
            <div key={t.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{t.event}</span>
              <span className="text-xs text-muted">{t.date}</span>
              {t.description && <span className="truncate max-w-80">…{t.description.slice(0, 60)}</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}