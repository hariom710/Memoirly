import { useMemo } from 'react';
import { RecentlyDeletedScreen } from '../components/RecentlyDeletedScreen.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { useSession } from '../lib/session.js';

export default function Trash() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverJournalSource(keys) : null), [keys]);

  if (!source) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <RecentlyDeletedScreen source={source} />
    </div>
  );
}
