import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { login, unlock } from '../src/lib/auth.js';
import { sessionStore } from '../src/lib/session.js';
import { useSession } from '../src/lib/store.js';

export default function RecoveryScreen() {
  const [username, setUsername] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const setSession = useSession((state) => state.setSession);

  return (
    <View className="flex-1 justify-center bg-canvas p-6">
      <Text className="mb-6 text-2xl font-semibold text-ink">Recover your memories</Text>
      <TextInput aria-label="Username" testID="recovery-username" className="mb-3 rounded-xl bg-white p-4" onChangeText={setUsername} />
      <TextInput aria-label="Recovery key" testID="recovery-key" className="mb-6 rounded-xl bg-white p-4" onChangeText={setRecoveryKey} />
      {error && <Text className="mb-3 text-red-600">{error}</Text>}
      <Button
        title="Recover access" testID="recovery-submit"
        onPress={() =>
          void (async () => {
            try {
              const tokens = await login(username, '', recoveryKey);
              const keys = await unlock(tokens.accessToken, '', recoveryKey);
              await sessionStore.saveRefresh(tokens.refreshToken);
              setSession(username, tokens.accessToken, keys);
              router.replace('/(app)');
            } catch {
              setError('Incorrect username or recovery key');
            }
          })()
        }
      />
    </View>
  );
}
