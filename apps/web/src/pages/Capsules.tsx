import { useEffect, useMemo } from 'react';
import { useSession } from '../lib/session.js';
import { serverCapsuleSource } from '../lib/server-capsule-source.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { TimeCapsuleScreen } from '../components/TimeCapsuleScreen.js';

export default function Capsules() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverCapsuleSource(keys) : null), [keys]);
  const journalSource = useMemo(() => (keys ? serverJournalSource(keys) : null), [keys]);
  useEffect(() => { if (!keys) window.dispatchEvent(new Event('pagehide')); }, [keys]);
  if (!source || !journalSource) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-brand">Time Capsules</h1>
      <TimeCapsuleScreen source={source} journalSource={journalSource} />
    </div>
  );
}
