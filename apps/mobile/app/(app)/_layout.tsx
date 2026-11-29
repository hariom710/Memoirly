import { Redirect, Stack } from 'expo-router';
import { useEffect } from 'react';
import { useSession } from '../../src/lib/store.js';

export default function AppLayout() {
  const keys = useSession((state) => state.keys);
  const autoLockMs = useSession((state) => state.autoLockMs);
  const lock = useSession((state) => state.lock);

  useEffect(() => {
    if (!keys) return;
    const timer = setInterval(() => {
      if (Date.now() - lastActivity > autoLockMs) lock();
    }, 1000);
    return () => clearInterval(timer);
  }, [keys, autoLockMs, lock]);

  if (!keys) return <Redirect href="/login" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

const lastActivity = Date.now();
