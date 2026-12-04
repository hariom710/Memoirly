import { useEffect, useMemo } from 'react';
import { useSession } from '../lib/session.js';
import { serverCollectionSource } from '../lib/server-collection-source.js';
import { CollectionsScreen } from '../components/CollectionsScreen.js';

export default function Collections() {
  const keys = useSession((state) => state.keys);
  const source = useMemo(() => (keys ? serverCollectionSource(keys) : null), [keys]);
  useEffect(() => { if (!keys) window.dispatchEvent(new Event('pagehide')); }, [keys]);
  if (!source) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-brand">Collections</h1>
      <CollectionsScreen source={source} />
    </div>
  );
}
