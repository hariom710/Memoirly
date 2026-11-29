import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import { z } from 'zod/v4';
import { register } from '../src/lib/auth.js';

const schema = z
  .object({ username: z.string().min(3), password: z.string().min(12), confirm: z.string() })
  .refine((data) => data.password === data.confirm, { path: ['confirm'], message: 'Passwords differ' });
type Form = z.infer<typeof schema>;

export default function RegisterScreen() {
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const { setValue, handleSubmit } = useForm<Form>({ resolver: zodResolver(schema) });

  return (
    <ScrollView className="bg-canvas p-6">
      <Text className="mb-6 text-3xl font-semibold text-ink">Start your memoir</Text>
      {recoveryKey ? (
        <View>
          <Text className="mb-2 text-ink">Save this recovery key. It is shown once.</Text>
          <Text selectable className="mb-4 rounded-xl bg-lavender p-4 font-mono">{recoveryKey}</Text>
          <Button title="I saved it" testID="recovery-confirm" onPress={() => setConfirmed(true)} />
          {confirmed && <Button title="Continue to login" testID="recovery-continue" onPress={() => router.replace('/login')} />}
        </View>
      ) : (
        <View>
          <TextInput aria-label="Username" testID="register-username" className="mb-3 rounded-xl bg-white p-4" onChangeText={(v) => setValue('username', v)} />
          <TextInput aria-label="Password" testID="register-password" secureTextEntry className="mb-3 rounded-xl bg-white p-4" onChangeText={(v) => setValue('password', v)} />
          <TextInput aria-label="Confirm password" testID="register-confirm" secureTextEntry className="mb-6 rounded-xl bg-white p-4" onChangeText={(v) => setValue('confirm', v)} />
          <Button title="Create account" testID="register-submit" onPress={() => void handleSubmit(async ({ username, password }) => setRecoveryKey(await register(username, password)))()} />
        </View>
      )}
    </ScrollView>
  );
}
