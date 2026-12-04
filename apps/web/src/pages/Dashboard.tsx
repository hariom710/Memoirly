import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../lib/session.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { serverTrackerSource } from '../lib/server-tracker-source.js';
import { serverCapsuleSource } from '../lib/server-capsule-source.js';
import { serverCollectionSource } from '../lib/server-collection-source.js';
import { DashboardScreen } from '../components/DashboardScreen.js';

export default function Dashboard() {
  const keys = useSession((state) => state.keys);
  const navigate = useNavigate();
  const source = useMemo(() => {
    if (!keys) return null;
    const journal = serverJournalSource(keys);
    const trackers = serverTrackerSource(keys);
    const capsules = serverCapsuleSource(keys);
    const collections = serverCollectionSource(keys);
    return {
      listEntries: () => journal.listEntries(),
      listTrackerValues: <T,>(kind: string) => trackers.listTrackerValues<T>(kind),
      listTimeCapsules: () => capsules.listTimeCapsules(),
      listCollections: () => collections.listCollections(),
      listAttachments: () => journal.listAttachments(),
    };
  }, [keys]);
  useEffect(() => { if (!keys) window.dispatchEvent(new Event('pagehide')); }, [keys]);
  if (!source) return null;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-brand">Dashboard</h1>
      <DashboardScreen source={source} onNavigate={(t) => navigate(t)} />
    </div>
  );
}
