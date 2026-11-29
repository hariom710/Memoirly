import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, router } from 'expo-router';
import { Button, Text, TextInput, View } from 'react-native';
import { z } from 'zod/v4';
import { login, unlock } from '../src/lib/auth.js';
import { sessionStore } from '../src/lib/session.js';
import { useSession } from '../src/lib/store.js';

const schema = z.object({ username: z.string().min(3), password: z.string().min(1) });
type Form = z.infer<typeof schema>;

export default function LoginScreen() {
  const setSession = useSession((state) => state.setSession);
  const { setValue, handleSubmit } = useForm<Form>({ resolver: zodResolver(schema) });

  return (
    <View className="flex-1 justify-center bg-canvas p-6">
      <Text className="mb-6 text-3xl font-semibold text-ink">memoirly</Text>
      <TextInput
        aria-label="Username" testID="login-username"
        autoComplete="username"
        className="mb-3 rounded-xl border border-slate-200 bg-white p-4"
        onChangeText={(value) => setValue('username', value)}
      />
      <TextInput
        aria-label="Password" testID="login-password"
        autoComplete="current-password"
        secureTextEntry
        className="mb-6 rounded-xl border border-slate-200 bg-white p-4"
        onChangeText={(value) => setValue('password', value)}
      />
      <Button
        title="Unlock your memories" testID="login-submit"
        onPress={() =>
          void handleSubmit(async ({ username, password }) => {
            const tokens = await login(username, password);
            const keys = await unlock(tokens.accessToken, password);
            await sessionStore.saveRefresh(tokens.refreshToken);
            setSession(username, tokens.accessToken, keys);
            router.replace('/(app)');
          })()
        }
      />
      <Link href="/register">Create account</Link>
      <Link href="/recovery">Forgot password?</Link>
    </View>
  );
}
