import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod/v4';
import { Wordmark } from '../components/Brand.js';
import { Button, Card, ErrorText, Input, Label } from '../components/ui.js';
import { post } from '../lib/api.js';
import { createVault } from '../lib/crypto-client.js';

const schema = z
  .object({
    username: z.string().min(3).max(32).regex(/^[A-Za-z0-9_.-]+$/),
    password: z.string().min(12, 'Use at least 12 characters'),
    confirm: z.string(),
  })
  .refine((data) => data.password === data.confirm, { path: ['confirm'], message: 'Passwords differ' });
type Form = z.infer<typeof schema>;

interface StartResponse {
  registrationResponse: string;
}

export default function Register() {
  const navigate = useNavigate();
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  });

  const submit = handleSubmit(async ({ username, password }) => {
    try {
      await opaque.ready;
      const { envelope, recoveryKey: key } = await createVault(password);

      const passwordReg = opaque.client.startRegistration({ password });
      const passwordStart = await post<StartResponse>('/auth/register/start', {
        username,
        registrationRequest: passwordReg.registrationRequest,
      });
      const passwordRecord = opaque.client.finishRegistration({
        clientRegistrationState: passwordReg.clientRegistrationState,
        registrationResponse: passwordStart.registrationResponse,
        password,
      });

      const recoveryReg = opaque.client.startRegistration({ password: key });
      const recoveryStart = await post<StartResponse>('/auth/register/start', {
        username,
        registrationRequest: recoveryReg.registrationRequest,
        kind: 'recovery',
      });
      const recoveryRecord = opaque.client.finishRegistration({
        clientRegistrationState: recoveryReg.clientRegistrationState,
        registrationResponse: recoveryStart.registrationResponse,
        password: key,
      });

      await post('/auth/register/finish', {
        username,
        registrationRecord: passwordRecord.registrationRecord,
        recoveryRecord: recoveryRecord.registrationRecord,
        envelope,
      });
      setRecoveryKey(key);
    } catch (error) {
      setError('root', { message: error instanceof Error ? error.message : 'Registration failed' });
    }
  });

  if (recoveryKey) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,var(--color-lavender),var(--color-canvas)_60%)] p-4">
        <Card className="w-full max-w-lg">
          <h1 className="mb-2 text-2xl font-semibold tracking-tight">Save your recovery key</h1>
          <p className="mb-4 text-sm text-muted">
            This is the only time it is shown. Store it offline — it unlocks your memories if you forget your password.
          </p>
          <pre className="mb-6 break-all rounded-xl bg-lavender p-4 font-mono text-sm">{recoveryKey}</pre>
          <Button onClick={() => navigate('/login')} className="w-full">I saved it — go to login</Button>
        </Card>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,var(--color-lavender),var(--color-canvas)_60%)] p-4">
      <Card className="w-full max-w-md">
        <div className="mb-8"><Wordmark /></div>
        <h1 className="mb-2 text-2xl font-semibold tracking-tight">Start your memoir</h1>
        <p className="mb-6 text-sm text-muted">Privacy-first journaling. Your password never leaves this browser.</p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="username">Username</Label>
            <Input id="username" autoComplete="username" {...register('username')} />
            <ErrorText>{errors.username?.message}</ErrorText>
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="new-password" {...register('password')} />
            <ErrorText>{errors.password?.message}</ErrorText>
          </div>
          <div>
            <Label htmlFor="confirm">Confirm password</Label>
            <Input id="confirm" type="password" autoComplete="new-password" {...register('confirm')} />
            <ErrorText>{errors.confirm?.message}</ErrorText>
          </div>
          <ErrorText>{errors.root?.message}</ErrorText>
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Creating keys…' : 'Create account'}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">
          Already registered? <Link to="/login" className="font-semibold text-brand">Log in</Link>
        </p>
      </Card>
    </main>
  );
}
