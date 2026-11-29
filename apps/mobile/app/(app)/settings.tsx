import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import { api } from '../../src/lib/api.js';
import { benchmarkArgon2id } from '../../src/lib/benchmark.js';
import { exportEncryptedBackup } from '../../src/lib/backup.js';
import { enableBiometricKeys } from '../../src/lib/biometric.js';
import { changePassword } from '../../src/lib/auth.js';
import { getCryptoProvider } from '@memoirly/crypto';
import { scheduleDailyReminder } from '../../src/lib/notifications.js';
import { sessionStore } from '../../src/lib/session.js';
import { useSession } from '../../src/lib/store.js';

export default function SettingsScreen() {
  const { accessToken, username, keys, autoLockMs, setAutoLockMs, setKeys, lock } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  return (
    <ScrollView className="flex-1 bg-canvas p-6">
      <Text className="mb-6 text-2xl font-semibold text-ink">Settings</Text>
      <TextInput aria-label="Current password" secureTextEntry className="mb-3 rounded-xl bg-white p-4" onChangeText={setCurrent} />
      <TextInput aria-label="New password" secureTextEntry className="mb-3 rounded-xl bg-white p-4" onChangeText={setNext} />
      <Button title="Change password" onPress={() => void (async () => {
        try {
          setKeys(await changePassword(accessToken!, current, next));
          setMessage('Password changed. Entries were not re-encrypted.');
        } catch {
          setMessage('Could not change password.');
        }
      })()} />

      <View className="my-6">
        <Button title="Enable biometric unlock" onPress={() => void enableBiometricKeys(getCryptoProvider(), keys)} />
      </View>
      <View className="my-3">
        <Button title="Export encrypted backup" onPress={() => void api.export(accessToken!).then(exportEncryptedBackup)} />
      </View>
      <View className="my-3">
        <Button title="Auto-lock: 5 minutes (tap for 1 minute)" onPress={() => setAutoLockMs(autoLockMs === 60_000 ? 300_000 : 60_000)} />
      </View>
      <View className="my-3">
        <Button title="Enable daily reminder" onPress={() => void scheduleDailyReminder()} />
      </View>
      <View className="my-3">
        <Button title="Benchmark Argon2id" onPress={() => void benchmarkArgon2id().then((ms) => setMessage(`Argon2id: ${ms} ms on this device`))} />
      </View>
      <View className="my-3">
        <Button title="Log out" testID="logout-button" onPress={() => void (async () => {
          await api.logout(accessToken!);
          await sessionStore.clearRefresh();
          lock();
          router.replace('/login');
        })()} />
      </View>
      {message && <Text className="mt-4 text-ink">{message}</Text>}
      <Text className="mt-6 text-sm text-slate-500">Signed in as {username}</Text>
      <Pressable onLongPress={() => router.push('/diagnostics')}>
        <Text className="mt-8 text-center text-xs text-slate-400"testID="version">Memoirly v1.0.0</Text>
      </Pressable>
    </ScrollView>
  );
}
