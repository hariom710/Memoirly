import { useEffect, useMemo } from 'react';
import { useSession } from '../lib/session.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { DataPortabilityScreen } from '../components/DataPortabilityScreen.js';

export default function Data() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverJournalSource(keys) : null), [keys]);
  useEffect(() => { if (!keys) window.dispatchEvent(new Event('pagehide')); }, [keys]);
  if (!source) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <h1 className="m-editorial">Your data, your choice.</h1>
      <DataPortabilityScreen source={source} />
    </div>
  );
}
