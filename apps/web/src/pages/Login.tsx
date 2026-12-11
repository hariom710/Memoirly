import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod/v4';
import { AuthShell, Button, ErrorText, Input, Label, PasswordField } from '../components/ui.js';
import { api, post } from '../lib/api.js';
import { unlockVault } from '../lib/crypto-client.js';
import { useSession } from '../lib/session.js';
import type { VaultEnvelope } from '@memoirly/crypto';

const schema = z.object({
  username: z.string().min(3),
  password: z.string().min(1, 'Password is required'),
});
type Form = z.infer<typeof schema>;

export default function Login() {
  const navigate = useNavigate();
  const setSession = useSession((state) => state.setSession);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  });

  const submit = handleSubmit(async ({ username, password }) => {
    try {
      await opaque.ready;
      const { clientLoginState, startLoginRequest } = opaque.client.startLogin({ password });
      const { loginId, loginResponse } = await post<{ loginId: string; loginResponse: string }>(
        '/auth/login/start',
        { username, startLoginRequest, kind: 'password' },
      );
      const result = opaque.client.finishLogin({ clientLoginState, loginResponse, password });
      if (!result) throw new Error('Invalid credentials');
      await post('/auth/login/finish', { loginId, finishLoginRequest: result.finishLoginRequest });

      const vault = await api<{ username: string; envelope: VaultEnvelope }>('/account/vault');
      const keys = await unlockVault(password, vault.envelope);
      setSession(vault.username, keys);
      navigate('/');
    } catch {
      setError('root', { message: 'Incorrect username or password' });
    }
  });

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Your memories deserve a private place."
      footer={<>
        No account? <Link to="/register" className="font-semibold text-brand">Sign up</Link>
        <br />
        Forgot your password? <Link to="/recovery" className="font-semibold text-brand">Use recovery key</Link>
      </>}
    >
      <form onSubmit={submit} className="space-y-4" data-testid="login-form">
        <div>
          <Label htmlFor="username">Username</Label>
          <Input id="username" autoComplete="username" {...register('username')} />
          <ErrorText>{errors.username?.message}</ErrorText>
        </div>
        <PasswordField id="password" label="Password" autoComplete="current-password" {...register('password')} />
        <ErrorText>{errors.password?.message}</ErrorText>
        <ErrorText>{errors.root?.message}</ErrorText>
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Unlocking…' : 'Unlock your memories'}
        </Button>
      </form>
    </AuthShell>
  );
}
