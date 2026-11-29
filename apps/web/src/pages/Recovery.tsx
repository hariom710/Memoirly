import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod/v4';
import { Button, Card, ErrorText, Input, Label } from '../components/ui.js';
import { api, post } from '../lib/api.js';
import { unlockWithRecovery } from '../lib/crypto-client.js';
import { useSession } from '../lib/session.js';
import type { VaultEnvelope } from '@memoirly/crypto';

const schema = z.object({
  username: z.string().min(3),
  recoveryKey: z.string().min(20),
});
type Form = z.infer<typeof schema>;

export default function Recovery() {
  const navigate = useNavigate();
  const setSession = useSession((state) => state.setSession);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  });

  const submit = handleSubmit(async ({ username, recoveryKey }) => {
    try {
      await opaque.ready;
      const login = opaque.client.startLogin({ password: recoveryKey });
      const { loginId, loginResponse } = await post<{ loginId: string; loginResponse: string }>(
        '/auth/login/start',
        { username, startLoginRequest: login.startLoginRequest, kind: 'recovery' },
      );
      const result = opaque.client.finishLogin({ clientLoginState: login.clientLoginState, loginResponse, password: recoveryKey });
      if (!result) throw new Error('Invalid recovery key');
      await post('/auth/login/finish', { loginId, finishLoginRequest: result.finishLoginRequest });

      const vault = await api<{ username: string; envelope: VaultEnvelope }>('/account/vault');
      const keys = await unlockWithRecovery(recoveryKey, vault.envelope);
      setSession(vault.username, keys);
      navigate('/');
    } catch {
      setError('root', { message: 'Incorrect username or recovery key' });
    }
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,var(--color-lavender),var(--color-canvas)_60%)] p-4">
      <Card className="w-full max-w-md">
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">Recover your memories</h1>
        <p className="mb-6 text-sm text-muted">Enter the recovery key you saved when you joined Memoirly.</p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="username">Username</Label>
            <Input id="username" autoComplete="username" {...register('username')} />
          </div>
          <div>
            <Label htmlFor="recoveryKey">Recovery key</Label>
            <Input id="recoveryKey" autoComplete="off" spellCheck={false} {...register('recoveryKey')} />
          </div>
          <ErrorText>{errors.root?.message}</ErrorText>
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Recovering…' : 'Recover access'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">
          <Link to="/login" className="font-semibold text-brand">Back to login</Link>
        </p>
      </Card>
    </main>
  );
}
