import { FORMAT_VERSION } from '@memoirly/crypto';
import type { VaultEnvelope } from '@memoirly/crypto';
import { zodResolver } from '@hookform/resolvers/zod';
import { Download, KeyRound, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { Button, Card, ErrorText, Input, Label } from '../components/ui.js';
import { AppearanceSettings } from '../components/AppearanceSettings.js';
import { NlpSettings } from '../components/NlpSettings.js';
import { ApiError, api, put } from '../lib/api.js';
import { rotateAuthRecord } from '../lib/auth-record.js';
import { serverJournalSource } from '../lib/server-journal-source.js';
import { serverProfileSource } from '../lib/profile.js';
import { PrivateProfileSettings } from '../components/PrivateProfileSettings.js';
import { readBackupText } from '../lib/backup-file.js';
import {
  downloadJson,
  fetchEncryptedBackup,
  getBackupLimitBytes,
  parseBackup,
  previewImport,
  type DestinationEntry,
  type EncryptedBackup,
  type PreviewCounts,
} from '../lib/backup.js';
import {
  decryptString,
  encryptString,
  rewrapRecoveryKey,
  rewrapVault,
  unlockVault,
  unlockWithRecovery,
} from '../lib/crypto-client.js';
import { markConflicted, queueWrite } from '../lib/outbox.js';
import { passwordStrength } from '../lib/password-strength.js';
import { useSession } from '../lib/session.js';

const passwordSchema = z
  .object({
    current: z.string().min(1),
    next: z.string().min(12, 'Use at least 12 characters'),
    confirm: z.string(),
  })
  .refine((data) => data.next === data.confirm, { path: ['confirm'], message: 'Passwords differ' });
type PasswordForm = z.infer<typeof passwordSchema>;

interface ImportPreview {
  backup: EncryptedBackup;
  counts: PreviewCounts;
  destination: Map<string, DestinationEntry>;
  journal: Map<string, { version: number; updatedAt: string }>;
  templates: Map<string, { version: number; updatedAt: string }>;
}

export default function Settings() {
  const keys = useSession((state) => state.keys)!;
  const username = useSession((state) => state.username)!;
  const replaceKeys = useSession((state) => state.replaceKeys);
  const [message, setMessage] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [recoveryProof, setRecoveryProof] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importSecret, setImportSecret] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const { register, handleSubmit, reset, setError, watch, formState: { errors, isSubmitting } } =
    useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) });

  const profileSource = useMemo(() => serverProfileSource(serverJournalSource(keys)), [keys]);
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
      setRecoveryProof('');
    } catch {
      setMessage('Could not rotate the recovery key.');
    }
  };

  const exportEncrypted = async () => {
    try {
      const backup = await fetchEncryptedBackup();
      downloadJson(`memoirly-${backup.username}-encrypted.json`, backup);
      setMessage('Encrypted backup downloaded. Keep your password or recovery key — without it this file cannot be opened.');
    } catch {
      setMessage('Could not download the encrypted backup.');
    }
  };

  const exportReadable = async () => {
    try {
      const backup = await fetchEncryptedBackup();
      const decrypted = await Promise.all(
        backup.entries.map(async (entry) => ({
          date: entry.date,
          content: await decryptString(keys.content, entry.contentCt),
          food: entry.foodCt ? await decryptString(keys.food, entry.foodCt) : '',
        })),
      );
      downloadJson(`memoirly-${username}-readable.json`, decrypted);
      setMessage('Plaintext backup downloaded. Anyone who opens this file can read your diary.');
    } catch {
      setMessage('Could not download the readable backup.');
    }
  };

  const chooseFile = async (file: File | undefined) => {
    setPreview(null);
    setImportMessage('');
    if (!file) return;
    try {
      const { text, size } = await readBackupText(file, getBackupLimitBytes());
      const backup = parseBackup(text, size, getBackupLimitBytes());
      const destination: DestinationEntry[] = [];
      for (const entry of backup.entries) {
        try {
          destination.push(await api<DestinationEntry>(`/entries/${entry.date}`));
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
      }
      const counts = previewImport(backup.entries, destination);
      const journal = new Map<string, { version: number; updatedAt: string }>();
      for (const record of backup.journalEntries ?? []) {
        try {
          const existing = await api<{ version: number; updatedAt: string }>(`/journal/entries/${record.id}`);
          journal.set(record.id, existing);
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
      }
      const templates = new Map<string, { version: number; updatedAt: string }>();
      const remoteTemplates = await api<{ templates: Array<{ id: string; version: number; updatedAt: string }> }>('/journal/templates');
      for (const template of remoteTemplates.templates) templates.set(template.id, { version: template.version, updatedAt: template.updatedAt });
      for (const record of backup.journalEntries ?? []) {
        const existing = journal.get(record.id);
        if (!existing) counts.added += 1;
        else if (Date.parse(existing.updatedAt) > Date.parse(record.updatedAt)) counts.skippedNewer += 1;
        else counts.changed += 1;
      }
      for (const template of backup.journalTemplates ?? []) {
        const existing = templates.get(template.id);
        if (!existing) counts.added += 1;
        else if (Date.parse(existing.updatedAt) > Date.parse(template.updatedAt)) counts.skippedNewer += 1;
        else counts.changed += 1;
      }
      setPreview({ backup, counts, destination: new Map(destination.map((entry) => [entry.date, entry])), journal, templates });
      setImportMessage(
        `${counts.added} to add, ${counts.changed} to change, ${counts.skippedNewer} newer saved entries skipped.`,
      );
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Could not read the backup file.');
    }
  };

  const importBackup = async () => {
    if (!preview || !importSecret) {
      setImportMessage('Enter the backup password or recovery key first.');
      return;
    }
    setImportBusy(true);
    try {
      let sourceKeys;
      try {
        sourceKeys = await unlockVault(importSecret, preview.backup.envelope);
      } catch {
        try {
          sourceKeys = await unlockWithRecovery(importSecret, preview.backup.envelope);
        } catch {
          throw new Error('Wrong backup password or recovery key, or the file was changed.');
        }
      }
      let added = 0;
      let changed = 0;
      let skipped = 0;
      let conflicted = 0;
      for (const entry of preview.backup.entries) {
        const existing = preview.destination.get(entry.date);
        if (existing && Date.parse(existing.updatedAt) > Date.parse(entry.updatedAt)) {
          skipped += 1;
          continue;
        }
        try {
          const content = await decryptString(sourceKeys.content, entry.contentCt);
          const food = entry.foodCt ? await decryptString(sourceKeys.food, entry.foodCt) : '';
          const payload = {
            contentCt: await encryptString(keys.content, content),
            foodCt: food ? await encryptString(keys.food, food) : null,
            formatVersion: FORMAT_VERSION,
          };
          try {
            await put(`/entries/${entry.date}`, payload, existing ? `"${existing.version}"` : undefined);
            if (existing) changed += 1;
            else added += 1;
          } catch (error) {
            if (!(error instanceof ApiError && error.status === 409)) throw error;
            // Same rule as a normal save: freeze the row for the user to resolve on the diary page.
            let server: { contentCt: string; foodCt: string | null; version: number } | null = null;
            try {
              server = await api(`/entries/${entry.date}`);
            } catch {
              // Offline: keep the local ciphertext; the diary can resolve it later.
            }
            await queueWrite(
              markConflicted(
                { date: entry.date, ...payload, version: existing?.version },
                {
                  contentCt: server?.contentCt ?? null,
                  foodCt: server?.foodCt ?? null,
                  version: server?.version ?? 0,
                },
              ),
            );
            conflicted += 1;
          }
        } catch (error) {
          throw new Error(`Could not import ${entry.date}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      for (const record of preview.backup.journalEntries ?? []) {
        const existing = preview.journal.get(record.id);
        if (existing && Date.parse(existing.updatedAt) > Date.parse(record.updatedAt)) {
          skipped += 1;
          continue;
        }
        try {
          const plain = await decryptString(sourceKeys.content, record.recordCt);
          const body = { recordCt: await encryptString(keys.content, plain), formatVersion: record.formatVersion };
          if (existing) {
            await put(`/journal/entries/${record.id}`, body, `"${existing.version}"`);
            changed += 1;
          } else {
            await api('/journal/entries', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: record.id, date: record.date, kind: record.kind, ...body }),
            });
            added += 1;
            if (record.deletedAt) {
              await api(`/journal/entries/${record.id}/trash`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'If-Match': '1' },
                body: '{}',
              });
            }
          }
        } catch (error) {
          throw new Error(`Could not import journal entry ${record.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      for (const template of preview.backup.journalTemplates ?? []) {
        const existingAt = preview.templates.get(template.id);
        if (existingAt && Date.parse(existingAt.updatedAt) > Date.parse(template.updatedAt)) {
          skipped += 1;
          continue;
        }
        const nameCt = await encryptString(keys.content, await decryptString(sourceKeys.content, template.nameCt));
        const bodyCt = await encryptString(keys.content, await decryptString(sourceKeys.content, template.bodyCt));
        const payload = { id: template.id, nameCt, bodyCt, formatVersion: template.formatVersion };
        if (existingAt) {
          await put(`/journal/templates/${template.id}`, payload, `"${existingAt.version}"`);
          changed += 1;
        } else {
          await api('/journal/templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          added += 1;
        }
      }
      setPreview(null);
      setImportSecret('');
      setImportMessage(
        `Imported ${added} added, ${changed} changed, ${skipped} newer entries skipped` +
          `${conflicted ? `, ${conflicted} conflicts waiting on the diary page` : ''}.`,
      );
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Import failed.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
      <AppearanceSettings />
      <NlpSettings />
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
            <p className="mt-1 text-xs text-muted">Strength: {passwordStrength(watch('next') ?? '').label}</p>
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
        <PrivateProfileSettings source={profileSource}
          onRevisit={() => window.dispatchEvent(new Event('memoirly-revisit-onboarding'))} />
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Recovery key</h2>
          <p className="mb-4 text-sm text-muted">Replace the key that unlocks your vault if you forget your password.</p>
          <Button onClick={rotateRecovery}>Generate a new recovery key</Button>
          {newRecoveryKey && (
            <div className="mt-4">
              <p className="text-sm text-danger">Save this now — it will not be shown again.</p>
              <pre className="mt-2 break-all rounded-xl bg-lavender p-3 font-mono text-xs" data-testid="recovery-key">{newRecoveryKey}</pre>
              <Label htmlFor="recovery-proof">Type the new key again to confirm you saved it</Label>
              <Input id="recovery-proof" value={recoveryProof} autoComplete="off" spellCheck={false}
                onChange={(event) => setRecoveryProof(event.target.value)} />
              <Button className="mt-2" disabled={recoveryProof.trim() !== newRecoveryKey}
                onClick={() => { setNewRecoveryKey(null); setRecoveryProof(''); setMessage('New recovery key confirmed.'); }}>
                I saved it
              </Button>
            </div>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Backup</h2>
          <p className="mb-4 text-sm text-muted">
            Download an encrypted copy of every entry. Keep your password or recovery key — it is needed to restore the file.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void exportEncrypted()}>
              <Download size={18} /> Export memoir
            </Button>
            <Button
              className="bg-lavender text-ink hover:bg-lavender/80"
              onClick={() => void exportReadable()}
            >
              Export as readable text
            </Button>
          </div>
          <p className="mt-3 text-xs text-danger">
            Warning: “Export as readable text” writes your diary in plain text. Anyone with the file can read it.
          </p>
        </Card>
        <Card>
          <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold">
            <Upload size={20} className="text-brand" /> Import backup
          </h2>
          <p className="mb-4 text-sm text-muted">
            Import an encrypted Memoirly backup. Newer saved entries are never overwritten.
          </p>
          <input
            type="file"
            accept="application/json,.json"
            aria-label="Backup file"
            className="mb-3 block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-brand file:px-4 file:py-2 file:text-on-accent"
            onChange={(event) => void chooseFile(event.target.files?.[0])}
          />
          {preview && (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {preview.counts.added} to add, {preview.counts.changed} to change,{' '}
                {preview.counts.skippedNewer} newer saved entries skipped.
              </p>
              <div>
                <Label htmlFor="backup-secret">Backup password or recovery key</Label>
                <Input
                  id="backup-secret"
                  type="password"
                  value={importSecret}
                  onChange={(event) => setImportSecret(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <Button onClick={() => void importBackup()} disabled={importBusy || !importSecret}>
                Import entries
              </Button>
            </div>
          )}
          {importMessage && (
            <p role="status" className="mt-3 text-sm text-muted">{importMessage}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
