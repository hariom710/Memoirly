import { Redirect } from 'expo-router';
import { useSession } from '../src/lib/store.js';

export default function Index() {
  const keys = useSession((state) => state.keys);
  return keys ? <Redirect href="/(app)" /> : <Redirect href="/login" />;
}
