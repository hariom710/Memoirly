import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod/v4';
import { AuthShell, Button, ErrorText, Input, Label, PasswordField } from '../components/ui.js';
import { api, post, put } from '../lib/api.js';
import { rotateAuthRecord } from '../lib/auth-record.js';
import { rewrapFromRecovery, unlockWithRecovery } from '../lib/crypto-client.js';
import { useSession } from '../lib/session.js';
import type { VaultEnvelope } from '@memoirly/crypto';

const keySchema = z.object({
  username: z.string().min(3),
  recoveryKey: z.string().min(20),
});
const passwordSchema = z
  .object({ next: z.string().min(12, 'Use at least 12 characters'), confirm: z.string() })
  .refine((data) => data.next === data.confirm, { path: ['confirm'], message: 'Passwords differ' });
type KeyForm = z.infer<typeof keySchema>;
type PasswordForm = z.infer<typeof passwordSchema>;

export default function Recovery() {
  const navigate = useNavigate();
  const setSession = useSession((state) => state.setSession);
  const [stage, setStage] = useState<'key' | 'password'>('key');
  const [verified, setVerified] = useState<{ username: string; key: string; envelope: VaultEnvelope } | null>(null);
  const keyForm = useForm<KeyForm>({ resolver: zodResolver(keySchema) });
  const passwordForm = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) });
  const next = passwordForm.watch('next') ?? '';

  const verify = keyForm.handleSubmit(async ({ username, recoveryKey }) => {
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
      await unlockWithRecovery(recoveryKey, vault.envelope); // confirm the key unwraps this DEK
      setVerified({ username: vault.username, key: recoveryKey, envelope: vault.envelope });
      setStage('password');
    } catch {
      keyForm.setError('root', { message: 'Incorrect username or recovery key' });
    }
  });

  const reset = passwordForm.handleSubmit(async ({ next: newPassword }) => {
    if (!verified) return;
    try {
      const result = await rewrapFromRecovery(verified.key, newPassword, verified.envelope);
      await put('/account/password', {
        wrappedDek: result.envelope.wrappedDek,
        envelope: result.envelope,
      });
      await rotateAuthRecord(newPassword, 'password');
      setSession(verified.username, result.keys);
      setVerified(null);
      navigate('/');
    } catch {
      passwordForm.setError('root', {
        message: 'Could not finish the password change. Your recovery key still works — try again with it.',
      });
    }
  });

  if (stage === 'password' && verified) {
    return (
      <AuthShell title="Choose a new password"
        subtitle="Your encrypted entries stay under the same data key. Your recovery key remains valid."
        footer={<Link to="/login" className="font-semibold text-brand">Back to login</Link>}>
        <form onSubmit={reset} className="space-y-4" data-testid="recovery-password-form">
          <PasswordField id="new-password" label="New password" autoComplete="new-password" showStrength
            value={next} {...passwordForm.register('next')} />
          <ErrorText>{passwordForm.formState.errors.next?.message}</ErrorText>
          <PasswordField id="confirm-password" label="Confirm new password" autoComplete="new-password"
            {...passwordForm.register('confirm')} />
          <ErrorText>{passwordForm.formState.errors.confirm?.message}</ErrorText>
          <ErrorText>{passwordForm.formState.errors.root?.message}</ErrorText>
          <Button type="submit" disabled={passwordForm.formState.isSubmitting} className="w-full">
            {passwordForm.formState.isSubmitting ? 'Updating…' : 'Set new password'}
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?"
      subtitle="Enter the recovery key you saved when you joined Memoirly."
      footer={<Link to="/login" className="font-semibold text-brand">Back to login</Link>}>
      <form onSubmit={verify} className="space-y-4" data-testid="recovery-key-form">
        <div>
          <Label htmlFor="username">Username</Label>
          <Input id="username" autoComplete="username" {...keyForm.register('username')} />
        </div>
        <div>
          <Label htmlFor="recoveryKey">Recovery key</Label>
          <Input id="recoveryKey" autoComplete="off" spellCheck={false} {...keyForm.register('recoveryKey')} />
        </div>
        <ErrorText>{keyForm.formState.errors.root?.message}</ErrorText>
        <Button type="submit" disabled={keyForm.formState.isSubmitting} className="w-full">
          {keyForm.formState.isSubmitting ? 'Verifying…' : 'Verify recovery key'}
        </Button>
      </form>
    </AuthShell>
  );
}
