import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';
import { biometricUnlock, biometricsEnrolled } from '../src/lib/biometric.js';
import { configureCrypto } from '../src/lib/crypto/index.js';
import { useSession } from '../src/lib/store.js';

export default function UnlockScreen() {
  const [error, setError] = useState<string | null>(null);
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const setKeys = useSession((state) => state.setKeys);
  const username = useSession((state) => state.username);

  useEffect(() => {
    void biometricsEnrolled().then(setHasBiometrics);
  }, []);

  return (
    <View className="flex-1 justify-center bg-canvas p-6">
      <Text testID="unlock-title" className="mb-6 text-2xl font-semibold text-ink">Unlock, {username}</Text>
      {error && <Text className="mb-3 text-red-600">{error}</Text>}
      {hasBiometrics && (
        <Button
          title="Unlock with biometrics"
          onPress={() =>
            void (async () => {
              configureCrypto();
              const keys = await biometricUnlock((await import('@memoirly/crypto')).getCryptoProvider());
              if (keys) {
                setKeys(keys);
                router.replace('/(app)');
              } else {
                setError('Biometrics unavailable — use your password.');
              }
            })()
          }
        />
      )}
      <Button title="Use password" testID="use-password" onPress={() => router.replace('/login')} />
      <Text className="mt-6 text-ink">Forgot your password? Use the recovery key from login.</Text>
    </View>
  );
}
