import { useEffect, useMemo } from 'react';
import { TrackerHub } from '../components/TrackerHub.js';
import { serverTrackerSource } from '../lib/server-tracker-source.js';
import { useSession } from '../lib/session.js';

export default function Trackers() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverTrackerSource(keys) : null), [keys]);

  // Clear decrypted tracker state on logout / account change (keys cleared).
  useEffect(() => {
    if (!keys) window.dispatchEvent(new Event('pagehide'));
  }, [keys]);

  if (!source) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-brand">Trackers</h1>
      <TrackerHub source={source} />
    </div>
  );
}
