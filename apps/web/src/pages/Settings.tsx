import { zodResolver } from '@hookform/resolvers/zod';
import * as opaque from '@serenity-kit/opaque';
import { Download, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { Button, Card, ErrorText, Input, Label } from '../components/ui.js';
import { api, post, put } from '../lib/api.js';
import {
  decryptString,
  rewrapRecoveryKey,
  rewrapVault,
} from '../lib/crypto-client.js';
import { useSession } from '../lib/session.js';
import type { VaultEnvelope } from '@memoirly/crypto';

const passwordSchema = z
  .object({
    current: z.string().min(1),
    next: z.string().min(12, 'Use at least 12 characters'),
    confirm: z.string(),
  })
  .refine((data) => data.next === data.confirm, { path: ['confirm'], message: 'Passwords differ' });
type PasswordForm = z.infer<typeof passwordSchema>;

async function rotateAuthRecord(
  secret: string,
  kind: 'password' | 'recovery',
): Promise<void> {
  await opaque.ready;
  const registration = opaque.client.startRegistration({ password: secret });
  const { registrationResponse } = await post<{ registrationResponse: string }>(
    '/account/auth-record/start',
    { registrationRequest: registration.registrationRequest, kind },
  );
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState: registration.clientRegistrationState,
    registrationResponse,
    password: secret,
  });
  await put('/account/auth-record', { registrationRecord, kind });
}

export default function Settings() {
  const keys = useSession((state) => state.keys)!;
  const username = useSession((state) => state.username)!;
  const replaceKeys = useSession((state) => state.replaceKeys);
  const [message, setMessage] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } =
    useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) });

  const vault = () => api<{ username: string; envelope: VaultEnvelope }>('/account/vault');

  const changePassword = handleSubmit(async ({ current, next }) => {
    try {
      const { envelope } = await vault();
      const result = await rewrapVault(current, next, envelope);
      await put('/account/password', {
        wrappedDek: result.envelope.wrappedDek,
        envelope: result.envelope,
      });
      await rotateAuthRecord(next, 'password');
      replaceKeys(result.keys);
      reset();
      setMessage('Password changed. All entries remain encrypted under the same data key.');
    } catch {
      setError('root', { message: 'Could not change the password — check your current password.' });
    }
  });

  const rotateRecovery = async () => {
    try {
      const { envelope } = await vault();
      const password = (document.getElementById('current-password') as HTMLInputElement | null)?.value;
      if (!password) {
        setMessage('Enter your current password above before rotating the recovery key.');
        return;
      }
      const result = await rewrapRecoveryKey(password, envelope);
      await put('/account/recovery', { wrappedDekRecovery: result.envelope.wrappedDekRecovery });
      await rotateAuthRecord(result.recoveryKey, 'recovery');
      setNewRecoveryKey(result.recoveryKey);
    } catch {
      setMessage('Could not rotate the recovery key.');
    }
  };

  const exportBackup = async () => {
    const backup = await api<{
      envelope: VaultEnvelope;
      entries: Array<{ date: string; contentCt: string; foodCt: string | null }>;
    }>('/account/export');
    const decrypted = await Promise.all(
      backup.entries.map(async (entry) => ({
        date: entry.date,
        content: await decryptString(keys.content, entry.contentCt),
        food: entry.foodCt ? await decryptString(keys.food, entry.foodCt) : '',
      })),
    );
    const url = URL.createObjectURL(new Blob([JSON.stringify(decrypted, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `memoirly-${username}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
      <Card>
        <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold">
          <KeyRound size={20} className="text-brand" /> Change password
        </h2>
        <p className="mb-4 text-sm text-muted">Only the key wrapping is redone — entries are untouched.</p>
        <form onSubmit={changePassword} className="space-y-3">
          <div>
            <Label htmlFor="current-password">Current password</Label>
            <Input id="current-password" type="password" autoComplete="current-password" {...register('current')} />
            <ErrorText>{errors.current?.message}</ErrorText>
          </div>
          <div>
            <Label htmlFor="next-password">New password</Label>
            <Input id="next-password" type="password" autoComplete="new-password" {...register('next')} />
            <ErrorText>{errors.next?.message}</ErrorText>
          </div>
          <div>
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input id="confirm-password" type="password" autoComplete="new-password" {...register('confirm')} />
            <ErrorText>{errors.confirm?.message}</ErrorText>
          </div>
          <ErrorText>{errors.root?.message}</ErrorText>
          <Button type="submit" disabled={isSubmitting}>Change password</Button>
        </form>
        {message && <p className="mt-4 text-sm text-muted">{message}</p>}
      </Card>

      <div className="space-y-6">
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Recovery key</h2>
          <p className="mb-4 text-sm text-muted">Replace the key that unlocks your vault if you forget your password.</p>
          <Button onClick={rotateRecovery}>Generate a new recovery key</Button>
          {newRecoveryKey && (
            <div className="mt-4">
              <p className="text-sm text-red-600">Save this now — it will not be shown again.</p>
              <pre className="mt-2 break-all rounded-xl bg-lavender p-3 font-mono text-xs">{newRecoveryKey}</pre>
            </div>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Backup</h2>
          <p className="mb-4 text-sm text-muted">Download a decrypted copy of every entry.</p>
          <Button onClick={() => void exportBackup()}>
            <Download size={18} /> Export memoir
          </Button>
        </Card>
      </div>
    </div>
  );
}
