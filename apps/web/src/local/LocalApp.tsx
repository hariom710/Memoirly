import { argon2Kat, fromHex, toHex, vector } from '@memoirly/crypto/fixtures';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button, Card, ErrorText, Input, Label, PasswordField } from '../components/ui.js';
import { AppShell } from '../components/AppShell.js';
import { type ModuleId } from '../lib/navigation.js';
import { loadScopedProfile, localProfileSource } from '../lib/profile.js';
import { deleteVaultSession } from '../lib/vault-deletion.js';
import { getProfileName, setProfileName, subscribeProfileName } from '../lib/profile-cache.js';
import { useSyncExternalStore } from 'react';
import type { PrivateProfile } from '@memoirly/vault';
import { Onboarding } from '../components/Onboarding.js';
import { PrivateProfileSettings } from '../components/PrivateProfileSettings.js';
import { JournalScreen } from '../components/JournalScreen.js';
import { TrackerHub } from '../components/TrackerHub.js';
import { TimeCapsuleScreen } from '../components/TimeCapsuleScreen.js';
import { CollectionsScreen } from '../components/CollectionsScreen.js';
import { RecentlyDeletedScreen } from '../components/RecentlyDeletedScreen.js';
import { DashboardScreen } from '../components/DashboardScreen.js';
import { AppearanceSettings } from '../components/AppearanceSettings.js';
import { NlpSettings } from '../components/NlpSettings.js';
import { DataPortabilityScreen } from '../components/DataPortabilityScreen.js';
import { EntryAttachments } from '../components/EntryAttachments.js';
import { DiaryBrowse } from '../components/DiaryBrowse.js';
import { RichTextEditor } from '../components/RichTextEditor.js';
import { readableStats } from '../lib/analytics.js';
import { getBackupLimitBytes } from '../lib/backup-limit.js';
import { readBackupText } from '../lib/backup-file.js';
import { beginNlpSession, clearNlpSession } from '../lib/nlp-settings.js';
import { todayKey } from '../lib/date.js';
import { announceSecurityReset, clearSensitiveClipboard, useSecurityEpoch, watchLockEvents } from '../lib/lock-events.js';
import { passwordStrength } from '../lib/password-strength.js';
import { LocalDataSource, VaultOperationCancelled, type LocalStore } from '../lib/data-source.js';
import { IndexedDbVaultStore } from '../lib/local-store.js';
import { localJournalSource } from '../lib/journal-source.js';
import { addVaultId, listVaultAliases, listVaultIds, removeVaultId, setVaultAlias } from '../lib/vault-registry.js';
import type { BackupPreview, Entry } from '@memoirly/vault';
import { runStoreContract } from '@memoirly/vault';
import { clearActionHistory, recordAction } from '../lib/action-history.js';

type Screen = 'loading' | 'create' | 'proof' | 'unlock' | 'reset' | 'dashboard' | 'diary' | 'journal' | 'trackers' | 'capsules' | 'collections' | 'data' | 'settings' | 'diagnostics' | 'trash';
type SaveStatus = 'Saved' | 'Saving…' | 'Unsaved' | 'Offline' | 'Conflict' | 'Failed';

/** Every screen that holds decrypted vault state is subject to auto-lock. */
const UNLOCKED_SCREENS: Screen[] = ['proof', 'dashboard', 'diary', 'journal', 'trackers', 'capsules', 'collections', 'data', 'settings', 'diagnostics', 'trash'];
const SCREEN_MODULE: Partial<Record<Screen, ModuleId>> = {
  dashboard: 'dashboard', diary: 'diary', journal: 'journal', trackers: 'trackers',
  capsules: 'capsules', collections: 'collections', data: 'data', settings: 'settings',
  diagnostics: 'diagnostics', trash: 'trash',
};
const IDLE_WAIT_MS = 2000;

const RELEASES_URL = 'https://github.com/hariom710/Memoirly/releases';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function LocalApp({
  store,
  storeFactory,
  autoBackup,
}: {
  store?: LocalStore;
  storeFactory?: (namespace?: string) => LocalStore;
  autoBackup?: (bytes: Uint8Array, retention: number) => Promise<void>;
} = {}) {
  const defaultFactory = (namespace?: string) => store ?? new IndexedDbVaultStore(undefined, namespace);
  const factory = storeFactory ?? defaultFactory;
  const storeFor = (id: string | null) => factory(id && id !== 'default' ? id : undefined);
  const [vaultIds, setVaultIds] = useState<string[]>(() => listVaultIds());
  const [activeId, setActiveId] = useState<string | null>(() => listVaultIds()[0] ?? null);
  const dsRef = useRef<LocalDataSource | null>(null);
  if (!dsRef.current) dsRef.current = new LocalDataSource(storeFor(activeId));
  const ds = dsRef.current;
  const [screen, setScreen] = useState<Screen>('loading');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [proof, setProof] = useState('');
  const [date, setDate] = useState(todayKey());
  const [showDiaryBrowse, setShowDiaryBrowse] = useState(false);
  const [content, setContent] = useState('');
  const [food, setFood] = useState('');
  const [status, setStatus] = useState<SaveStatus>('Saved');
  const [diaryFocus, setDiaryFocus] = useState(false);
  const diaryStats = useMemo(() => readableStats(content), [content]);
  const [failureCount, setFailureCount] = useState(0);
  const [autoLockMinutes, setAutoLockMinutes] = useState(
    Number(localStorage.getItem('memoirly-auto-lock-minutes') ?? '15'),
  );
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(localStorage.getItem('memoirly-auto-backup') === '1');
  const [autoBackupMinutes, setAutoBackupMinutes] = useState(Number(localStorage.getItem('memoirly-auto-backup-minutes') ?? '60'));
  const [backupRetention, setBackupRetention] = useState(Number(localStorage.getItem('memoirly-backup-retention') ?? '7'));
  const [trashRetention, setTrashRetention] = useState(Number(localStorage.getItem('memoirly-trash-retention-days') ?? '30'));
  const [importText, setImportText] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [vaultAliases, setVaultAliases] = useState(() => listVaultAliases());
  const [aliasDraft, setAliasDraft] = useState('');
  const [resetKey, setResetKey] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [privateProfile, setPrivateProfile] = useState<PrivateProfile | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const profileName = useSyncExternalStore(subscribeProfileName, getProfileName, () => '');
  const [diagnostics, setDiagnostics] = useState('');
  const journalSource = useMemo(() => localJournalSource(ds), [ds]);
  const profileSource = useMemo(() => localProfileSource(ds), [ds]);
  const dashboardSource = useMemo(() => ({
    listEntries: () => ds.listEntries() as Promise<import('../lib/journal-source.js').JournalRecord[]>,
    listTrackerValues: <T,>(kind: string) => ds.listTrackerValues<T>(kind),
    listTimeCapsules: () => ds.listTimeCapsules(),
    listCollections: () => ds.listCollections(),
    listAttachments: () => ds.listAttachments(),
  }), [ds]);
  const pressTimer = useRef<number | null>(null);
  const contentRef = useRef(content);
  const foodRef = useRef(food);
  contentRef.current = content;
  foodRef.current = food;
  // Last durably written diary value, used to invert diary edits on undo.
  const diarySaved = useRef<{ date: string; content: string; food: string }>({ date, content: '', food: '' });
  const skipNextSave = useRef(false);
  const unlockingRef = useRef(false);
  const lockBusyRef = useRef(false);
  const securityGen = useRef(0);
  const securityEpoch = useSecurityEpoch();
  const isCurrent = (gen: number) => gen === securityGen.current;

  /** Drop every decrypted form, preview and result held by LocalApp itself. */
  const clearTransient = () => {
    setPassword(''); setConfirm(''); setRecoveryKey(''); setProof('');
    setDate(todayKey()); setContent(''); setFood(''); setStatus('Saved');
    setImportText(''); setImportPassword(''); setPreview(null);
    setDeletePassword(''); setDeleteConfirm(''); setDiagnostics('');
    setResetKey(''); setResetPassword(''); setResetConfirm('');
    setPrivateProfile(null); setShowOnboarding(false);
    setFailureCount(0); setMessage('Vault locked.');
  };

  /** Invalidate UI callbacks and remount keyed screens before clearing state. */
  const invalidate = () => {
    const gen = ++securityGen.current;
    clearTransient();
    announceSecurityReset();
    clearActionHistory();
    return gen;
  };

  const finishLock = async (gen: number) => {
    try {
      await ds.waitForIdle(IDLE_WAIT_MS);
    } catch { /* a stuck operation must not keep the vault unlocked */ }
    if (isCurrent(gen)) ds.forceLock();
    lockBusyRef.current = false;
  };

  const lockVault = () => {
    if (lockBusyRef.current) return;
    lockBusyRef.current = true;
    const gen = invalidate();
    setScreen('unlock');
    void finishLock(gen);
  };

  useEffect(() => {
    ds.store.getHeader().then((h) => setScreen(h ? 'unlock' : 'create')).catch((error) => setMessage(String(error)));
  }, [ds]);

  useEffect(() => { setAliasDraft(listVaultAliases()[activeId ?? ''] ?? ''); }, [activeId]);

  useEffect(() => {
    if (!UNLOCKED_SCREENS.includes(screen)) return;
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(lockVault, autoLockMinutes * 60_000);
    };
    const stopLockEvents = watchLockEvents(lockVault);
    for (const event of ['pointerdown', 'keydown'] as const) window.addEventListener(event, reset);
    reset();
    return () => {
      window.clearTimeout(timer);
      for (const event of ['pointerdown', 'keydown'] as const) window.removeEventListener(event, reset);
      stopLockEvents();
    };
  }, [ds, screen, autoLockMinutes]);

  useEffect(() => {
    if (!UNLOCKED_SCREENS.includes(screen) || !ds.isUnlocked()) return;
    const gen = securityGen.current;
    void ds.pruneTrash(trashRetention).catch((error) => { if (isCurrent(gen)) setMessage(String(error)); });
  }, [ds, screen, trashRetention]);

  useEffect(() => {
    if (!autoBackup || !autoBackupEnabled || !ds.isUnlocked()) return;
    if (!UNLOCKED_SCREENS.includes(screen)) return;
    let current = true;
    const gen = securityGen.current;
    const run = () => {
      void ds.exportBackup()
        .then((text) => { if (current && isCurrent(gen)) return autoBackup(new TextEncoder().encode(text), backupRetention); })
        .catch((error) => { if (current && isCurrent(gen)) setMessage(String(error)); });
    };
    run();
    const timer = window.setInterval(run, autoBackupMinutes * 60_000);
    return () => { current = false; window.clearInterval(timer); };
  }, [ds, screen, autoBackup, autoBackupEnabled, autoBackupMinutes, backupRetention]);

  useEffect(() => {
    if (screen !== 'diary' || !ds.isUnlocked()) return;
    let active = true;
    const gen = securityGen.current;
    ds.readEntry(date).then((entry) => {
      if (!active || !isCurrent(gen)) return;
      const loadedContent = entry?.content ?? '';
      const loadedFood = entry?.food ?? '';
      // Never overwrite text the user already typed while the read was in flight.
      if (!contentRef.current && !foodRef.current) {
        if (loadedContent || loadedFood) skipNextSave.current = true;
        setContent(loadedContent);
        setFood(loadedFood);
      }
      diarySaved.current = { date, content: loadedContent, food: loadedFood };
      setStatus('Saved');
    }).catch((error) => { if (active && isCurrent(gen)) { setStatus('Failed'); setMessage(String(error)); } });
    return () => { active = false; };
  }, [ds, date, screen]);

  useEffect(() => {
    if (screen !== 'diary' || !ds.isUnlocked()) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    const gen = securityGen.current;
    const writeDate = date;
    const writeContent = content;
    const writeFood = food;
    const before = { ...diarySaved.current };
    const timer = window.setTimeout(() => {
      setStatus('Saving…');
      ds.writeEntry(writeDate, writeContent, writeFood)
        .then(() => {
          if (!isCurrent(gen)) return;
          setStatus('Saved');
          // Record only after the durable write succeeded.
          if (before.content !== writeContent || before.food !== writeFood) {
            const after = { date: writeDate, content: writeContent, food: writeFood };
            const previous = before;
            const activeDs = ds;
            recordAction({
              label: 'Diary entry updated',
              undo: async () => {
                await activeDs.writeEntry(previous.date, previous.content, previous.food);
                skipNextSave.current = true;
                setDate(previous.date); setContent(previous.content); setFood(previous.food);
                diarySaved.current = previous;
              },
              redo: async () => {
                await activeDs.writeEntry(after.date, after.content, after.food);
                skipNextSave.current = true;
                setDate(after.date); setContent(after.content); setFood(after.food);
                diarySaved.current = after;
              },
            });
            diarySaved.current = after;
          }
        })
        .catch((error) => { if (isCurrent(gen)) { setStatus('Failed'); setMessage(String(error)); } });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [ds, date, content, food, screen]);

  const switchVault = async (id: string) => {
    const gen = invalidate();
    try { await ds.waitForIdle(IDLE_WAIT_MS); } catch { /* force below */ }
    if (!isCurrent(gen)) return;
    clearNlpSession();
    ds.forceLock();
    clearSensitiveClipboard();
    dsRef.current = new LocalDataSource(storeFor(id));
    setActiveId(id);
    setScreen('unlock');
  };

  const createVault = async () => {
    const gen = invalidate();
    try { await ds.waitForIdle(IDLE_WAIT_MS); } catch { /* force below */ }
    if (!isCurrent(gen)) return;
    clearNlpSession();
    ds.forceLock();
    const id = crypto.randomUUID();
    dsRef.current = new LocalDataSource(storeFor(id));
    setActiveId(id);
    setVaultIds(addVaultId(id));
    setScreen('create');
  };

  const deleteCurrentVault = async () => {
    await deleteVaultSession(ds, isCurrent, {
      invalidate,
      onLocked: () => { clearNlpSession(); setScreen('unlock'); },
      onSuccess: () => {
        const remaining = removeVaultId(activeId ?? '');
        setVaultIds(remaining);
        const next = remaining[0] ?? null;
        dsRef.current = new LocalDataSource(storeFor(next));
        setActiveId(next);
        setMessage('Vault deleted.');
        setScreen(next ? 'unlock' : 'create');
      },
      onError: setMessage,
    }, IDLE_WAIT_MS);
  };

  const create = async () => {
    const gen = securityGen.current;
    try {
      const made = await ds.create(password);
      if (!isCurrent(gen)) { ds.forceLock(); return; }
      beginNlpSession(activeId ?? 'default');
      if (!activeId) {
        setActiveId('default');
        setVaultIds(addVaultId('default'));
      }
      setRecoveryKey(made.recoveryKey);
      setScreen('proof');
      setMessage('');
    } catch (error) {
      if (isCurrent(gen)) setMessage(String(error));
    }
  };

  const unlock = async (method: 'password' | 'recovery' = 'password') => {
    if (unlockingRef.current) return;
    unlockingRef.current = true;
    const gen = securityGen.current;
    const secret = method === 'recovery' ? recoveryKey : password;
    const delay = failureCount >= 2 ? Math.min(5000, 500 * 2 ** (failureCount - 2)) : 0;
    if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
    try {
      if (method === 'recovery') await ds.unlockRecovery(secret);
      else await ds.unlock(secret);
      if (!isCurrent(gen)) return;
      beginNlpSession(activeId ?? 'default');
      setFailureCount(0);
      setScreen('dashboard');
      setMessage('');
      void loadProfile();
    } catch (error) {
      if (!isCurrent(gen)) return;
      if (error instanceof VaultOperationCancelled || String(error).includes('not IDLE')) {
        setMessage('Vault is locking. Try again shortly.');
      } else {
        setFailureCount((n) => n + 1);
        setMessage(method === 'recovery' ? 'Incorrect recovery key.' : 'Incorrect password.');
      }
    } finally {
      unlockingRef.current = false;
    }
  };

  const loadProfile = async () => {
    const gen = securityGen.current;
    const current = () => isCurrent(gen);
    try {
      await loadScopedProfile(
        profileSource,
        async () => (await ds.listDates().catch(() => [])).length > 0,
        (value) => {
          if (!current()) return;
          setPrivateProfile(value);
          setProfileName(value?.preferredName ?? '');
          setShowOnboarding(value === null || !value.onboardingDone || value.onboardingStep !== undefined);
        },
        current,
      );
    } catch { if (current()) setShowOnboarding(false); }
  };

  const finishProfile = async (value: PrivateProfile) => {
    setPrivateProfile(value);
    setProfileName(value.preferredName ?? '');
    setShowOnboarding(false);
  };

  const resetLocalPassword = async () => {
    if (resetPassword !== resetConfirm) { setMessage('Passwords differ.'); return; }
    const gen = securityGen.current;
    try {
      await ds.unlockRecovery(resetKey);
      if (!isCurrent(gen)) return;
      await ds.resetPasswordWithRecoveryKey(resetKey, resetPassword);
      if (!isCurrent(gen)) return;
      ds.forceLock();
      setPassword(resetPassword);
      setResetKey(''); setResetPassword(''); setResetConfirm('');
      setMessage('Password updated. Unlock with your new password.');
      setScreen('unlock');
    } catch (error) { if (isCurrent(gen)) setMessage(String(error)); }
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const gen = securityGen.current;
    try {
      const { text } = await readBackupText(file, getBackupLimitBytes());
      if (!isCurrent(gen)) return;
      setImportText(text);
      setPreview(null);
      setMessage('File loaded. Enter the password used to create that backup to preview it.');
    } catch (error) { if (isCurrent(gen)) setMessage(String(error)); }
  };

  const previewImport = async () => {
    const gen = securityGen.current;
    try {
      const result = await ds.previewBackup(importText, importPassword);
      if (!isCurrent(gen)) return;
      setPreview(result);
      setMessage('Preview ready. No records were changed yet.');
    } catch (error) { if (isCurrent(gen)) setMessage(String(error)); }
  };

  const runImport = async () => {
    const gen = securityGen.current;
    try {
      const result = await ds.importBackup(importText, importPassword);
      if (!isCurrent(gen)) return;
      setPreview(null);
      setImportText('');
      setMessage(`Imported: ${result.added} added, ${result.changed} changed, ${result.skippedNewer} newer skipped.`);
    } catch (error) { if (isCurrent(gen)) setMessage(String(error)); }
  };

  const runDiagnostics = async () => {
    const gen = securityGen.current;
    const provider = createWebProvider();
    const lines: string[] = [];
    try {
      const argon = await provider.argon2id(argon2Kat.password, fromHex(argon2Kat.salt), argon2Kat.kdf);
      lines.push(`Argon2id KAT: ${toHex(argon) === argon2Kat.expected ? 'PASS' : 'FAIL'}`);
    } catch (error) { lines.push(`Argon2id KAT: FAIL (${String(error)})`); }
    try {
      const hkdf = await provider.hkdfSha256(fromHex(vector.dek), new Uint8Array(0), new TextEncoder().encode('memoirly/content/v1'), 32);
      const key = await provider.importAesGcmKey(hkdf, false);
      const ct = await provider.encrypt(key, fromHex(vector.iv), fromHex(vector.plaintext));
      lines.push(`HKDF/AES-GCM vector: ${toHex(ct) === vector.ciphertext ? 'PASS' : 'FAIL'}`);
    } catch (error) { lines.push(`HKDF/AES-GCM vector: FAIL (${String(error)})`); }
    const times: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const start = performance.now();
      await provider.argon2id(`bench-${i}`, fromHex(argon2Kat.salt), argon2Kat.kdf);
      times.push(performance.now() - start);
    }
    const sorted = [...times].sort((a, b) => a - b);
    lines.push(`Argon2id ms min=${sorted[0]!.toFixed(0)} median=${sorted[1]!.toFixed(0)} max=${sorted[2]!.toFixed(0)}`);
    if (sorted[1]! > 3000) lines.push('WARNING: median exceeds 3 s — parameters were NOT lowered.');
    try {
      const bytes = new Uint8Array([1, 2, 3, 4]);
      await ds.store.putRecord('diagnostic-write', bytes);
      const read = await ds.store.getRecord('diagnostic-write');
      await ds.store.deleteRecord('diagnostic-write');
      lines.push(`Storage write/read: ${read && toHex(read) === toHex(bytes) ? 'PASS' : 'FAIL'}`);
    } catch (error) { lines.push(`Storage write/read: FAIL (${String(error)})`); }
    try {
      const header = await ds.store.getHeader();
      if (header) {
        const contract = await runStoreContract(ds.store, header);
        lines.push(`VaultStore contract: ${contract.every((c) => c.ok) ? 'PASS' : `FAIL (${contract.filter((c) => !c.ok).map((c) => c.name).join(', ')})`}`);
      } else lines.push('VaultStore contract: SKIP (no vault header)');
    } catch (error) { lines.push(`VaultStore contract: FAIL (${String(error)})`); }
    try {
      const audit = await ds.audit();
      lines.push(`Vault audit: ${audit.ok ? 'PASS' : `FAIL (${audit.issues.length} of ${audit.checked} records)`}`);
    } catch (error) { lines.push(`Vault audit: FAIL (${String(error)})`); }
    const storage = `${JSON.stringify({ ...localStorage })}${JSON.stringify({ ...sessionStorage })}`;
    lines.push(`Storage plaintext scan: ${storage.includes(password) || storage.includes(date) ? 'FAIL' : 'PASS'}`);
    lines.push(`Platform: ${navigator.userAgent}`);
    if (isCurrent(gen)) setDiagnostics(lines.join('\n'));
  };

  const strength = passwordStrength(password).label;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      {!UNLOCKED_SCREENS.includes(screen) && (
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-brand">Memoirly <span className="text-sm text-muted">(local)</span></h1>
        </header>
      )}
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}

      {(screen === 'create' || screen === 'unlock') && vaultIds.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="vault-select">Vault</Label>
            <select id="vault-select" value={activeId ?? ''} onChange={(e) => void switchVault(e.target.value)} className="rounded-xl border p-2">
              {vaultIds.map((id) => <option key={id} value={id}>{vaultAliases[id] ?? id.slice(0, 12)}</option>)}
            </select>
            <Button onClick={createVault}>New vault</Button>
          </div>
          <p className="mt-2 text-xs text-muted">Vaults are independent. Each has its own password, recovery key and encrypted records. Only opaque ids and any alias you choose are stored outside the vault — aliases are visible before unlock, so never use private information as an alias.</p>
        </Card>
      )}

      {screen === 'create' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Create a local vault</h2>
          <p className="mb-4 text-sm text-muted">Data stays on this device. There is no account and nobody can reset your password.</p>
          <div className="space-y-3">
            <PasswordField id="new-password" label="Password (12+ characters)" showStrength value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted">Strength: {strength}</p>
            <PasswordField id="confirm-password" label="Confirm password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <ErrorText>{password !== confirm && confirm ? 'Passwords differ' : undefined}</ErrorText>
            <Button disabled={password.length < 12 || password !== confirm} onClick={() => void create()}>Create vault</Button>
          </div>
        </Card>
      )}

      {screen === 'proof' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Save your recovery key</h2>
          <pre className="mb-3 break-all rounded-xl bg-lavender p-3 font-mono text-xs" data-testid="recovery-key">{recoveryKey}</pre>
          <p className="mb-3 text-sm text-danger">It is shown once. If you lose it together with your password, your data is gone.</p>
          <Label htmlFor="proof">Type the key again to continue</Label>
          <Input id="proof" value={proof} onChange={(e) => setProof(e.target.value)} />
          <div className="mt-3"><Button disabled={proof.trim() !== recoveryKey} onClick={() => { setScreen('dashboard'); void loadProfile(); }}>I saved it — continue</Button></div>
        </Card>
      )}

      {screen === 'unlock' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Unlock your diary</h2>
          {failureCount >= 2 && <p className="mb-2 text-xs text-muted">Repeated failures add a short local delay. This cannot stop offline attacks on a copied vault.</p>}
          <div className="space-y-3">
            <PasswordField id="unlock-password" label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button onClick={() => void unlock()}>Unlock</Button>
            <div><Label htmlFor="unlock-recovery">Recovery key</Label><Input id="unlock-recovery" value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} /></div>
            <Button onClick={() => void unlock('recovery')}>Unlock with recovery key</Button>
            <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={() => setScreen('reset')}>Forgot password? Use your recovery key</button>
          </div>
        </Card>
      )}

      {screen === 'reset' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Choose a new password</h2>
          <p className="mb-4 text-sm text-muted">Verify your recovery key first. Your encrypted entries stay under the same data key.</p>
          <div className="space-y-3">
            <div><Label htmlFor="reset-key">Recovery key</Label><Input id="reset-key" value={resetKey} onChange={(e) => setResetKey(e.target.value)} autoComplete="off" spellCheck={false} /></div>
            <PasswordField id="reset-password" label="New password" showStrength value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} />
            <PasswordField id="reset-confirm" label="Confirm new password" value={resetConfirm} onChange={(e) => setResetConfirm(e.target.value)} />
            <Button onClick={() => void resetLocalPassword()} disabled={!resetKey || resetPassword.length < 12 || resetPassword !== resetConfirm}>Set new password</Button>
            <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={() => setScreen('unlock')}>Back to unlock</button>
          </div>
        </Card>
      )}

      {UNLOCKED_SCREENS.includes(screen) && (
        <AppShell
          key={securityEpoch}
          mode="local"
          current={SCREEN_MODULE[screen] ?? 'dashboard'}
          vaultLabel={profileName || vaultAliases[activeId ?? ''] || (activeId ? activeId.slice(0, 8) : 'Local vault')}
          vaultIds={vaultIds}
          activeVaultId={activeId}
          onNavigate={(id) => setScreen(id === 'diagnostics' ? 'diagnostics' : id)}
          onLock={lockVault}
          onSwitchVault={(id) => void switchVault(id)}
          onNewVault={() => void createVault()}
        >
          {screen === 'diary' && (
            <>
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Diary mode">
              <Button className={showDiaryBrowse ? 'bg-lavender text-ink' : 'bg-brand text-on-accent'} aria-pressed={!showDiaryBrowse} onClick={() => setShowDiaryBrowse(false)}>Day</Button>
              <Button className={showDiaryBrowse ? 'bg-brand text-on-accent' : 'bg-lavender text-ink'} aria-pressed={showDiaryBrowse} onClick={() => setShowDiaryBrowse(true)}>Browse all entries</Button>
            </div>
            {showDiaryBrowse ? (
              <DiaryBrowse source={journalSource} onOpenDate={(value) => { setDate(value); setShowDiaryBrowse(false); }} />
            ) : (
            <Card>
              <div className="mb-4 flex items-center gap-3">
                <Label htmlFor="entry-date">Date</Label>
                <input id="entry-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border p-2" />
                <span className="ml-auto text-sm text-muted" data-testid="save-status">{status}</span>
              </div>
              <Input aria-label="Food log" placeholder="What did you eat?" value={food} onChange={(e) => setFood(e.target.value)} className="mb-3" />
              <RichTextEditor value={content} onChange={setContent} label="Diary entry" />
              <p className="mt-1 text-xs text-muted tabular-nums" data-testid="local-diary-stats">
                {diaryStats.words} words · {diaryStats.characters} characters · {diaryStats.minutes} min read
              </p>
              <Button className="bg-lavender text-ink" aria-pressed={diaryFocus} onClick={() => setDiaryFocus((current) => !current)}>
                {diaryFocus ? 'Exit focus mode' : 'Focus mode'}
              </Button>
              {diaryFocus && (
                <div className="m-glass fixed inset-0 z-50 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label="Focus writing mode">
                  <div className="m-card w-full max-w-4xl p-6">
                    <RichTextEditor value={content} onChange={setContent} label="Diary entry (focus mode)" />
                    <Button className="mt-4" onClick={() => setDiaryFocus(false)}>Done</Button>
                  </div>
                </div>
              )}
              <EntryAttachments source={journalSource} date={date} />
            </Card>
            )}
            </>
          )}
          {showOnboarding && screen === 'dashboard' && (
            <Onboarding key={privateProfile ? `step-${privateProfile.onboardingStep ?? 0}` : 'new'} source={profileSource} initial={privateProfile}
              onFinish={(value) => void finishProfile(value)}
              onSkip={() => void finishProfile({ preferredName: '', interests: [], onboardingDone: true })}
              onDashboard={() => setScreen('dashboard')} />
          )}
          {screen === 'dashboard' && <DashboardScreen source={dashboardSource} isLocal onNavigate={(t) => setScreen(t === '/journal' ? 'journal' : t === '/trackers' ? 'trackers' : t === '/capsules' ? 'capsules' : 'collections')} />}
          {screen === 'journal' && <JournalScreen source={journalSource} trackerSource={ds} collectionSource={ds} />}
          {screen === 'trackers' && <TrackerHub source={ds} />}
          {screen === 'capsules' && <TimeCapsuleScreen source={ds} journalSource={journalSource} />}
          {screen === 'collections' && <CollectionsScreen source={ds} />}
          {screen === 'trash' && <RecentlyDeletedScreen source={journalSource} />}
          {screen === 'data' && <DataPortabilityScreen source={journalSource} />}
          {screen === 'settings' && (
            <div className="space-y-6">
              <AppearanceSettings />
              <PrivateProfileSettings source={profileSource} onRevisit={(value) => {
                setPrivateProfile({ ...value, onboardingDone: false });
                setShowOnboarding(true);
                setScreen('dashboard');
              }} />
              <NlpSettings />
              <Card>
                <h2 className="mb-3 text-xl font-semibold">Security</h2>
                <div className="space-y-3">
                  <PasswordField id="current-pw" label="Current password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <PasswordField id="next-pw" label="New password" showStrength value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  <Button onClick={() => { const gen = securityGen.current; void ds.changePassword(password, confirm).then(() => { if (isCurrent(gen)) setMessage('Password changed. Entries were not re-encrypted.'); }).catch((e) => { if (isCurrent(gen)) setMessage(String(e)); }); }}>Change password</Button>
                  <Button onClick={() => { const gen = securityGen.current; void ds.regenerateRecoveryKey().then((key) => { if (isCurrent(gen)) { setRecoveryKey(key); setProof(''); setScreen('proof'); } }).catch((e) => { if (isCurrent(gen)) setMessage(String(e)); }); }}>Regenerate recovery key</Button>
                </div>
              </Card>
              <Card>
                <h2 className="mb-3 text-xl font-semibold">Local account alias</h2>
                <p className="mb-3 text-xs text-muted">Optional and visible before unlock. Use a neutral label — never private profile information.</p>
                <Label htmlFor="vault-alias">Alias for this vault</Label>
                <div className="flex flex-wrap gap-2">
                  <Input id="vault-alias" value={aliasDraft} maxLength={32} onChange={(e) => setAliasDraft(e.target.value)} className="max-w-xs" />
                  <Button onClick={() => {
                    if (!activeId) return;
                    setVaultAlias(activeId, aliasDraft);
                    setVaultAliases(listVaultAliases());
                    setMessage('Local alias saved.');
                  }}>Save alias</Button>
                </div>
              </Card>
              <Card>
                <h2 className="mb-3 text-xl font-semibold">Backup</h2>
                <div className="mb-3 space-y-2 rounded-xl bg-lavender p-3 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={autoBackupEnabled && !!autoBackup} disabled={!autoBackup}
                      onChange={(e) => { setAutoBackupEnabled(e.target.checked); localStorage.setItem('memoirly-auto-backup', e.target.checked ? '1' : '0'); }} />
                    Automatic encrypted backups
                  </label>
                  {!autoBackup && <p className="text-xs text-muted">Unavailable in the plain browser build; desktop apps only.</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <Label htmlFor="auto-backup-frequency">Every</Label>
                    <select id="auto-backup-frequency" value={autoBackupMinutes} onChange={(e) => { const n = Number(e.target.value); setAutoBackupMinutes(n); localStorage.setItem('memoirly-auto-backup-minutes', String(n)); }} className="rounded-xl border p-1">
                      {[15, 30, 60, 240].map((n) => <option key={n} value={n}>{n} min</option>)}
                    </select>
                    <Label htmlFor="backup-retention">Keep</Label>
                    <select id="backup-retention" value={backupRetention} onChange={(e) => { const n = Number(e.target.value); setBackupRetention(n); localStorage.setItem('memoirly-backup-retention', String(n)); }} className="rounded-xl border p-1">
                      {[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>{n} backups</option>)}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="trash-retention">Encrypted trash retention</Label>
                    <select id="trash-retention" value={trashRetention} onChange={(e) => { const n = Number(e.target.value); setTrashRetention(n); localStorage.setItem('memoirly-trash-retention-days', String(n)); }} className="rounded-xl border p-1">
                      {[7, 30, 90, 365].map((n) => <option key={n} value={n}>{n} days</option>)}
                    </select>
                  </div>
                </div>
                <Button onClick={() => { const gen = securityGen.current; void ds.exportBackup().then((text) => { if (isCurrent(gen)) download('memoirly-local-backup.json', text); }).catch((e) => { if (isCurrent(gen)) setMessage(String(e)); }); }}>Export encrypted backup</Button>
                <p className="mt-1 text-xs text-muted">Portable vault: this encrypted file can be imported into any desktop install with its password or recovery key. It is re-encrypted under the new vault key.</p>
                <div className="mt-3"><Label htmlFor="backup-file">Import backup</Label><input id="backup-file" type="file" accept="application/json" onChange={(e) => void importFile(e)} /></div>
                <div className="mt-2"><Label htmlFor="backup-password">Backup password</Label><Input id="backup-password" type="password" value={importPassword} onChange={(e) => setImportPassword(e.target.value)} /></div>
                <div className="mt-2 flex gap-2">
                  <Button onClick={() => void previewImport()}>Preview</Button>
                  <Button onClick={() => { const gen = securityGen.current; void ds.verifyBackup(importText, importPassword).then((result) => { if (isCurrent(gen)) setMessage(`Backup verified: ${result.records} records.`); }).catch((error) => { if (isCurrent(gen)) setMessage(String(error)); }); }}>Verify backup</Button>
                  {preview && <Button onClick={() => void runImport()}>Import now</Button>}
                </div>
                {preview && <p className="mt-2 text-sm">Add {preview.added}, change {preview.changed}, skip {preview.skippedNewer} newer entries.</p>}
                <Button className="mt-3 bg-lavender text-ink" onClick={() => { const gen = securityGen.current; void ds.exportReadable().then((entries: Entry[]) => { if (isCurrent(gen)) download('memoirly-local-readable.json', JSON.stringify(entries, null, 2)); }).catch((e) => { if (isCurrent(gen)) setMessage(String(e)); }); }}>Export as readable text</Button>
                <p className="mt-1 text-xs text-danger">Readable export contains plaintext. Anyone with the file can read your diary.</p>
              </Card>
              <Card>
                <h2 className="mb-3 text-xl font-semibold">App</h2>
                <p className="text-sm text-muted">Auto-lock after inactivity</p>
                <select value={autoLockMinutes} onChange={(e) => { const n = Number(e.target.value); setAutoLockMinutes(n); localStorage.setItem('memoirly-auto-lock-minutes', String(n)); }} className="rounded-xl border p-2">
                  {[1, 5, 15, 30, 60].map((n) => <option key={n} value={n}>{n} min</option>)}
                </select>
                <div className="mt-3"><Button onClick={() => window.open(RELEASES_URL, '_blank')}>View releases on GitHub</Button></div>
                <div className="mt-4"><Label htmlFor="delete-confirm">Delete vault (type DELETE and enter password)</Label><Input id="delete-confirm" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} /><PasswordField id="delete-password" label="Delete password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} /><Button className="mt-2 bg-danger text-on-accent" disabled={deleteConfirm !== 'DELETE'} onClick={() => { const gen = securityGen.current; void ds.unlock(deletePassword).then(() => deleteCurrentVault()).catch((e) => { if (isCurrent(gen)) setMessage(String(e)); }); }}>Delete vault</Button></div>
                <p
                  className="mt-6 cursor-pointer text-xs text-muted"
                  onPointerDown={() => { const gen = securityGen.current; pressTimer.current = window.setTimeout(() => void runDiagnostics().then(() => { if (isCurrent(gen)) setScreen('diagnostics'); }), 800); }}
                  onPointerUp={() => { if (pressTimer.current) window.clearTimeout(pressTimer.current); }}
                >Memoirly local v1.0.0 — long-press for diagnostics</p>
              </Card>
            </div>
          )}
          {screen === 'diagnostics' && (
            <Card>
              <h2 className="mb-3 text-xl font-semibold">Diagnostics</h2>
              <pre data-testid="diagnostics-output" className="whitespace-pre-wrap break-all rounded-xl bg-lavender p-3 text-xs">{diagnostics}</pre>
              <Button className="mt-3" onClick={() => void navigator.clipboard.writeText(diagnostics).then(() => setMessage('Copied'))}>Copy</Button>
            </Card>
          )}
        </AppShell>
      )}
    </div>
  );
}
