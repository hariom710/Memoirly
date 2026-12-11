import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod/v4';
import { AuthShell, Button, ErrorText, Input, Label, PasswordField } from '../components/ui.js';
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
  const [proof, setProof] = useState('');
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
  });
  const password = watch('password') ?? '';

  const submit = handleSubmit(async ({ username, password: secret }) => {
    try {
      await opaque.ready;
      const { envelope, recoveryKey: key } = await createVault(secret);

      const passwordReg = opaque.client.startRegistration({ password: secret });
      const passwordStart = await post<StartResponse>('/auth/register/start', {
        username,
        registrationRequest: passwordReg.registrationRequest,
      });
      const passwordRecord = opaque.client.finishRegistration({
        clientRegistrationState: passwordReg.clientRegistrationState,
        registrationResponse: passwordStart.registrationResponse,
        password: secret,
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
      <AuthShell title="Save your recovery key"
        subtitle="This is the only time it is shown. Store it offline — it unlocks your memories if you forget your password.">
        <pre className="mb-4 break-all rounded-xl bg-lavender p-4 font-mono text-sm" data-testid="recovery-key">{recoveryKey}</pre>
        <Label htmlFor="recovery-proof">Type the key again to confirm you saved it</Label>
        <Input id="recovery-proof" value={proof} onChange={(event) => setProof(event.target.value)} autoComplete="off" spellCheck={false} />
        <Button className="mt-4 w-full" disabled={proof.trim() !== recoveryKey} onClick={() => navigate('/login')}>
          I saved it — go to login
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Start your memoir"
      subtitle="Privacy-first journaling. Your password never leaves this browser."
      footer={<>Already registered? <Link to="/login" className="font-semibold text-brand">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4" data-testid="register-form">
        <div>
          <Label htmlFor="username">Username</Label>
          <Input id="username" autoComplete="username" {...register('username')} />
          <ErrorText>{errors.username?.message}</ErrorText>
        </div>
        <div>
          <PasswordField id="password" label="Password" autoComplete="new-password" showStrength
            value={password} {...register('password')} />
          <ErrorText>{errors.password?.message}</ErrorText>
        </div>
        <div>
          <PasswordField id="confirm" label="Confirm password" autoComplete="new-password" {...register('confirm')} />
          <ErrorText>{errors.confirm?.message}</ErrorText>
        </div>
        <ErrorText>{errors.root?.message}</ErrorText>
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Creating keys…' : 'Create account'}
        </Button>
      </form>
    </AuthShell>
  );
}
