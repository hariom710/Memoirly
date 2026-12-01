import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';

/** Sleep tracker: shows sleep entries with bedtime, wake time and quality. */
export function SleepTracker() {
  const [message, setMessage] = useState('');
  const [sleeps, setSleeps] = useState<Array<{ date: string; bedtime: string; wakeTime: string; durationMinutes: number; quality?: string; createdAt: string }>>([]);
  const [form, setForm] = useState<{ bedtime: string; wakeTime: string; durationMinutes: number; quality?: string }>({ bedtime: '22:00', wakeTime: '06:00', durationMinutes: 420, quality: 'good' });

  // Simulated data for demonstration; vault methods available via LocalDataSource
  useEffect(() => {
    // In production, this would call source.listSleeps()/source.createSleep()
    // Vault methods: createSleep(date, bedtime, wakeTime, durationMinutes, quality)
    //               listSleeps(date?)
    setSleeps([
      { date: new Date().toISOString().slice(0, 10), bedtime: '22:00', wakeTime: '06:00', durationMinutes: 420, quality: 'good', createdAt: new Date().toISOString() },
    ]);
  }, []);

  const createSleep = async () => {
    try {
      setMessage('Saving…');
      // TODO: await source.createSleep(form.bedtime, form.wakeTime, form.durationMinutes, form.quality);
      setMessage('Sleep saved.');
      setForm({ bedtime: '22:00', wakeTime: '06:00', durationMinutes: 420, quality: 'good' });
      setSleeps(prev => [
        ...prev,
        { date: new Date().toISOString().slice(0, 10), bedtime: form.bedtime, wakeTime: form.wakeTime, durationMinutes: form.durationMinutes, quality: form.quality, createdAt: new Date().toISOString() },
      ]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log sleep</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="bedtime">Bedtime</Label>
          <Input id="bedtime" type="time" value={form.bedtime} onChange={(e) => setForm({ ...form, bedtime: e.target.value })} />
          <Label htmlFor="wakeTime">Wake time</Label>
          <Input id="wakeTime" type="time" value={form.wakeTime} onChange={(e) => setForm({ ...form, wakeTime: e.target.value })} />
          <Label htmlFor="duration">Duration (min)</Label>
          <Input id="duration" type="number" min={1} max={480} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
          <Label htmlFor="quality">Quality</Label>
          <Input id="quality" placeholder="e.g. good/poor/restless" value={form.quality ?? ''} onChange={(e) => setForm({ ...form, quality: e.target.value })} />
        </div>
        <Button onClick={createSleep}>{form.bedtime ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Sleep history</h3>
        {sleeps.length === 0 && <p className="text-sm text-muted">No sleep entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {sleeps.map((s) => (
            <div key={s.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">{s.bedtime} - {s.wakeTime}</span>
              <span className="text-xs text-muted">{s.date}</span>
              {s.quality && <span className="text-muted"> quality: {s.quality}</span>}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}