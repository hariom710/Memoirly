import { useMemo } from 'react';
import { JournalScreen } from '../components/JournalScreen.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { serverTrackerSource } from '../lib/server-tracker-source.js';
import { useSession } from '../lib/session.js';

export default function Journal() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverJournalSource(keys) : null), [keys]);
  const trackerSource = useMemo(() => (keys ? serverTrackerSource(keys) : null), [keys]);
  if (!source) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-brand">Journal</h1>
      <JournalScreen source={source} trackerSource={trackerSource ?? undefined} />
    </div>
  );
}
