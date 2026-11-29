import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as ScreenCapture from 'expo-screen-capture';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import '../global.css';
import { configureCrypto } from '../src/lib/crypto/index.js';
import { useSession } from '../src/lib/store.js';

configureCrypto();

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});

export default function RootLayout() {
  useEffect(() => {
    void ScreenCapture.preventScreenCaptureAsync();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') useSession.getState().lock();
    });
    return () => {
      subscription.remove();
      void ScreenCapture.allowScreenCaptureAsync();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false }} />
    </QueryClientProvider>
  );
}
