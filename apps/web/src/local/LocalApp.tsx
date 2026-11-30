import { argon2Kat, fromHex, toHex, vector } from '@memoirly/crypto/fixtures';
import { createWebProvider } from '@memoirly/crypto/web-provider';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button, Card, ErrorText, Input, Label } from '../components/ui.js';
import { todayKey } from '../lib/date.js';
import { LocalDataSource, type LocalStore, type RevisionInfo, type TrashInfo } from '../lib/data-source.js';
import type { BackupPreview, Entry, NewEntryInput } from '@memoirly/vault';
import { runStoreContract } from '@memoirly/vault';

type Screen = 'loading' | 'create' | 'proof' | 'unlock' | 'diary' | 'journal' | 'settings' | 'diagnostics';
type SaveStatus = 'Saved' | 'Saving…' | 'Error';

interface EditorState {
  id?: string;
  title: string;
  content: string;
  food: string;
  tagsText: string;
  category: string;
  mood: string;
  favourite: boolean;
  pinned: boolean;
}

const RELEASES_URL = 'https://github.com/hariom710/Memoirly/releases';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function LocalApp({ store }: { store?: LocalStore } = {}) {
  const dsRef = useRef<LocalDataSource | null>(null);
  if (!dsRef.current) dsRef.current = new LocalDataSource(store);
  const ds = dsRef.current;
  const [screen, setScreen] = useState<Screen>('loading');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [proof, setProof] = useState('');
  const [date, setDate] = useState(todayKey());
  const [content, setContent] = useState('');
  const [food, setFood] = useState('');
  const [status, setStatus] = useState<SaveStatus>('Saved');
  const [failureCount, setFailureCount] = useState(0);
  const [autoLockMinutes, setAutoLockMinutes] = useState(
    Number(localStorage.getItem('memoirly-auto-lock-minutes') ?? '15'),
  );
  const [importText, setImportText] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [diagnostics, setDiagnostics] = useState('');
  const [journal, setJournal] = useState<Entry[]>([]);
  const [journalDate, setJournalDate] = useState(todayKey());
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [revisions, setRevisions] = useState<RevisionInfo[]>([]);
  const [trash, setTrash] = useState<TrashInfo[]>([]);
  const pressTimer = useRef<number | null>(null);
  const skipNextSave = useRef(false);

  useEffect(() => {
    ds.store.getHeader().then((h) => setScreen(h ? 'unlock' : 'create')).catch((error) => setMessage(String(error)));
  }, [ds]);

  useEffect(() => {
    if (screen !== 'diary' && screen !== 'settings') return;
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        ds.lock();
        setScreen('unlock');
      }, autoLockMinutes * 60_000);
    };
    const hidden = () => {
      if (document.hidden) {
        ds.lock();
        setScreen('unlock');
      }
    };
    for (const event of ['pointerdown', 'keydown'] as const) window.addEventListener(event, reset);
    document.addEventListener('visibilitychange', hidden);
    reset();
    return () => {
      window.clearTimeout(timer);
      for (const event of ['pointerdown', 'keydown'] as const) window.removeEventListener(event, reset);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [ds, screen, autoLockMinutes]);

  useEffect(() => {
    if (screen !== 'journal' || !ds.isUnlocked()) return;
    ds.listEntries().then(setJournal).catch((error) => setMessage(String(error)));
  }, [ds, screen]);

  useEffect(() => {
    if (screen !== 'diary' || !ds.isUnlocked()) return;
    let active = true;
    ds.readEntry(date).then((entry) => {
      if (!active) return;
      skipNextSave.current = true;
      setContent(entry?.content ?? '');
      setFood(entry?.food ?? '');
      setStatus('Saved');
    }).catch((error) => { if (active) setStatus('Error'); setMessage(String(error)); });
    return () => { active = false; };
  }, [ds, date, screen]);

  useEffect(() => {
    if (screen !== 'diary' || !ds.isUnlocked()) return;
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      setStatus('Saving…');
      ds.writeEntry(date, content, food)
        .then(() => setStatus('Saved'))
        .catch((error) => { setStatus('Error'); setMessage(String(error)); });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [ds, date, content, food, screen]);

  const refreshJournal = () => {
    ds.listEntries().then(setJournal).catch((error) => setMessage(String(error)));
  };

  const startNewEntry = () => setEditor({
    title: '', content: '', food: '', tagsText: '', category: '', mood: '', favourite: false, pinned: false,
  });

  const startEditEntry = (entry: Entry) => setEditor({
    id: entry.id,
    title: entry.title ?? '',
    content: entry.content,
    food: entry.food ?? '',
    tagsText: (entry.tags ?? []).join(', '),
    category: entry.category ?? '',
    mood: entry.mood ?? '',
    favourite: entry.favourite ?? false,
    pinned: entry.pinned ?? false,
  });

  const saveEditor = async () => {
    if (!editor) return;
    const input: NewEntryInput = {
      title: editor.title,
      content: editor.content,
      food: editor.food,
      tags: editor.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean),
      category: editor.category,
      mood: editor.mood,
      favourite: editor.favourite,
      pinned: editor.pinned,
    };
    try {
      if (editor.id) await ds.updateEntry(editor.id, input);
      else await ds.createEntry(journalDate, input);
      setEditor(null);
      setMessage('Entry saved.');
      refreshJournal();
    } catch (error) { setMessage(String(error)); }
  };

  const runSearch = () => {
    if (!search.trim()) { refreshJournal(); return; }
    ds.searchEntries(search).then(setJournal).catch((error) => setMessage(String(error)));
  };

  const create = async () => {
    try {
      const made = await ds.create(password);
      setRecoveryKey(made.recoveryKey);
      setScreen('proof');
      setMessage('');
    } catch (error) { setMessage(String(error)); }
  };

  const unlock = async () => {
    const delay = failureCount >= 2 ? Math.min(5000, 500 * 2 ** (failureCount - 2)) : 0;
    if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
    try {
      await ds.unlock(password);
      setFailureCount(0);
      setScreen('diary');
      setMessage('');
    } catch {
      setFailureCount((n) => n + 1);
      setMessage('Incorrect password or recovery key.');
    }
  };

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportText(text);
      setPreview(null);
      setMessage('File loaded. Enter the password used to create that backup to preview it.');
    } catch (error) { setMessage(String(error)); }
  };

  const previewImport = async () => {
    try {
      const result = await ds.previewBackup(importText, importPassword);
      setPreview(result);
      setMessage('Preview ready. No records were changed yet.');
    } catch (error) { setMessage(String(error)); }
  };

  const runImport = async () => {
    try {
      const result = await ds.importBackup(importText, importPassword);
      setPreview(null);
      setImportText('');
      setMessage(`Imported: ${result.added} added, ${result.changed} changed, ${result.skippedNewer} newer skipped.`);
    } catch (error) { setMessage(String(error)); }
  };

  const runDiagnostics = async () => {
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
    const storage = `${JSON.stringify({ ...localStorage })}${JSON.stringify({ ...sessionStorage })}`;
    lines.push(`Storage plaintext scan: ${storage.includes(password) || storage.includes(date) ? 'FAIL' : 'PASS'}`);
    lines.push(`Platform: ${navigator.userAgent}`);
    setDiagnostics(lines.join('\n'));
  };

  const strength = password.length >= 16 ? 'strong' : password.length >= 12 ? 'acceptable' : 'too short';

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-brand">Memoirly <span className="text-sm text-muted">(local)</span></h1>
        {ds.isUnlocked() && <Button onClick={() => { ds.lock(); setScreen('unlock'); }}>Lock vault</Button>}
      </header>
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}

      {screen === 'create' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Create a local vault</h2>
          <p className="mb-4 text-sm text-muted">Data stays on this device. There is no account and nobody can reset your password.</p>
          <div className="space-y-3">
            <div><Label htmlFor="new-password">Password (12+ characters)</Label><Input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /><p className="text-xs text-muted">Strength: {strength}</p></div>
            <div><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
            <ErrorText>{password !== confirm && confirm ? 'Passwords differ' : undefined}</ErrorText>
            <Button disabled={password.length < 12 || password !== confirm} onClick={() => void create()}>Create vault</Button>
          </div>
        </Card>
      )}

      {screen === 'proof' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Save your recovery key</h2>
          <pre className="mb-3 break-all rounded-xl bg-lavender p-3 font-mono text-xs" data-testid="recovery-key">{recoveryKey}</pre>
          <p className="mb-3 text-sm text-red-600">It is shown once. If you lose it together with your password, your data is gone.</p>
          <Label htmlFor="proof">Type the key again to continue</Label>
          <Input id="proof" value={proof} onChange={(e) => setProof(e.target.value)} />
          <div className="mt-3"><Button disabled={proof.trim() !== recoveryKey} onClick={() => setScreen('diary')}>I saved it — continue</Button></div>
        </Card>
      )}

      {screen === 'unlock' && (
        <Card>
          <h2 className="mb-2 text-xl font-semibold">Unlock your diary</h2>
          {failureCount >= 2 && <p className="mb-2 text-xs text-muted">Repeated failures add a short local delay. This cannot stop offline attacks on a copied vault.</p>}
          <div className="space-y-3">
            <div><Label htmlFor="unlock-password">Password</Label><Input id="unlock-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <Button onClick={() => void unlock()}>Unlock</Button>
            <div><Label htmlFor="unlock-recovery">Recovery key</Label><Input id="unlock-recovery" value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} /></div>
            <Button onClick={() => void unlock()}>Unlock with recovery key</Button>
          </div>
        </Card>
      )}

      {(screen === 'diary' || screen === 'journal' || screen === 'settings' || screen === 'diagnostics') && (
        <>
          <nav className="flex gap-2">
            <Button className={screen === 'diary' ? '' : 'bg-lavender text-ink'} onClick={() => setScreen('diary')}>Diary</Button>
            <Button className={screen === 'journal' ? '' : 'bg-lavender text-ink'} onClick={() => setScreen('journal')}>Journal</Button>
            <Button className={screen === 'settings' ? '' : 'bg-lavender text-ink'} onClick={() => setScreen('settings')}>Settings</Button>
          </nav>
          {screen === 'diary' && (
            <Card>
              <div className="mb-4 flex items-center gap-3">
                <Label htmlFor="entry-date">Date</Label>
                <input id="entry-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border p-2" />
                <span className="ml-auto text-sm text-muted" data-testid="save-status">{status}</span>
              </div>
              <Input aria-label="Food log" placeholder="What did you eat?" value={food} onChange={(e) => setFood(e.target.value)} className="mb-3" />
              <textarea aria-label="Diary entry" className="h-64 w-full rounded-xl border p-4" placeholder="Capture a thought…" value={content} onChange={(e) => setContent(e.target.value)} />
            </Card>
          )}
          {screen === 'journal' && (
            <div className="space-y-6">
              <Card>
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <Label htmlFor="journal-date">Date</Label>
                  <input id="journal-date" type="date" value={journalDate} onChange={(e) => setJournalDate(e.target.value)} className="rounded-xl border p-2" />
                  <Button onClick={startNewEntry}>New entry</Button>
                </div>
                <div className="flex gap-2">
                  <Input aria-label="Search entries" placeholder="Search decrypted entries…" value={search} onChange={(e) => setSearch(e.target.value)} />
                  <Button onClick={runSearch}>Search</Button>
                </div>
              </Card>

              {editor && (
                <Card>
                  <h2 className="mb-3 text-xl font-semibold">{editor.id ? 'Edit entry' : 'New entry'}</h2>
                  <div className="space-y-3">
                    <div><Label htmlFor="entry-title">Title</Label><Input id="entry-title" value={editor.title} onChange={(e) => setEditor({ ...editor, title: e.target.value })} /></div>
                    <textarea aria-label="Journal content" className="h-56 w-full rounded-xl border p-4" placeholder="Write with Markdown…" value={editor.content} onChange={(e) => setEditor({ ...editor, content: e.target.value })} />
                    <div><Label htmlFor="entry-tags">Tags (comma separated)</Label><Input id="entry-tags" value={editor.tagsText} onChange={(e) => setEditor({ ...editor, tagsText: e.target.value })} /></div>
                    <div className="flex flex-wrap gap-3">
                      <div><Label htmlFor="entry-category">Category</Label><Input id="entry-category" value={editor.category} onChange={(e) => setEditor({ ...editor, category: e.target.value })} /></div>
                      <div><Label htmlFor="entry-mood">Mood</Label><Input id="entry-mood" value={editor.mood} onChange={(e) => setEditor({ ...editor, mood: e.target.value })} /></div>
                    </div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.favourite} onChange={(e) => setEditor({ ...editor, favourite: e.target.checked })} /> Favourite</label>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.pinned} onChange={(e) => setEditor({ ...editor, pinned: e.target.checked })} /> Pinned</label>
                    <p className="text-xs text-muted">{ds.wordCount({ date: journalDate, content: editor.content, food: editor.food, updatedAt: '' })} words</p>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => void saveEditor()}>Save entry</Button>
                      {editor.id && <Button onClick={() => { void ds.saveDraft(journalDate, { content: editor.content, title: editor.title }).then(() => setMessage('Draft saved encrypted.')).catch((e) => setMessage(String(e))); }}>Save draft</Button>}
                      <Button className="bg-lavender text-ink" onClick={() => setEditor(null)}>Cancel</Button>
                    </div>
                  </div>
                </Card>
              )}

              <Card>
                <h2 className="mb-3 text-xl font-semibold">Entries</h2>
                {journal.length === 0 && <p className="text-sm text-muted">No entries yet.</p>}
                <div className="space-y-3">
                  {journal.map((entry) => (
                    <div key={entry.id ?? entry.date} className="rounded-xl border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm">{entry.title || 'Untitled'}</strong>
                        <span className="text-xs text-muted">{entry.date}</span>
                        {entry.favourite && <span aria-label="Favourite">★</span>}
                        {entry.pinned && <span aria-label="Pinned">↑</span>}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{entry.content.slice(0, 200)}</p>
                      {(entry.tags?.length ?? 0) > 0 && <p className="mt-1 text-xs text-muted">{entry.tags!.join(', ')}</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button disabled={!entry.id} onClick={() => startEditEntry(entry)}>Edit</Button>
                        <Button disabled={!entry.id} onClick={() => { setRevisions([]); void ds.listRevisions(entry.id!).then(setRevisions).catch((e) => setMessage(String(e))); }}>History</Button>
                        <Button disabled={!entry.id} onClick={() => { void ds.moveToTrash(entry.id!).then(() => { setMessage('Entry moved to trash.'); refreshJournal(); }).catch((e) => setMessage(String(e))); }}>Move to trash</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {revisions.length > 0 && (
                <Card>
                  <h2 className="mb-3 text-xl font-semibold">Revision history</h2>
                  <div className="space-y-2">
                    {revisions.map((revision) => (
                      <div key={revision.id} className="flex items-center gap-3 rounded-xl border p-2 text-sm">
                        <span className="text-muted">{new Date(revision.savedAt).toLocaleString()}</span>
                        <span className="truncate">{revision.entry.content.slice(0, 60)}</span>
                        <Button onClick={() => { void ds.restoreRevision(revision.entry.id!, revision.id).then(() => { setMessage('Revision restored.'); setRevisions([]); refreshJournal(); }).catch((e) => setMessage(String(e))); }}>Restore</Button>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card>
                <h2 className="mb-3 text-xl font-semibold">Encrypted trash</h2>
                <Button onClick={() => { void ds.listTrash().then(setTrash).catch((e) => setMessage(String(e))); }}>Refresh trash</Button>
                <div className="mt-2 space-y-2">
                  {trash.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 rounded-xl border p-2 text-sm">
                      <span className="truncate">{item.entry.title || item.entry.content.slice(0, 40)}</span>
                      <Button onClick={() => { void ds.restoreFromTrash(item.id).then(() => { setMessage('Entry restored.'); setTrash([]); refreshJournal(); }).catch((e) => setMessage(String(e))); }}>Restore</Button>
                      <Button className="bg-lavender text-ink" onClick={() => { void ds.permanentlyDeleteTrash(item.id).then(() => { setMessage('Deleted permanently.'); setTrash([]); }).catch((e) => setMessage(String(e))); }}>Delete forever</Button>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
          {screen === 'settings' && (
            <div className="space-y-6">
              <Card>
                <h2 className="mb-3 text-xl font-semibold">Security</h2>
                <div className="space-y-3">
                  <div><Label htmlFor="current-pw">Current password</Label><Input id="current-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
                  <div><Label htmlFor="next-pw">New password</Label><Input id="next-pw" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
                  <Button onClick={() => { void ds.changePassword(password, confirm).then(() => setMessage('Password changed. Entries were not re-encrypted.')).catch((e) => setMessage(String(e))); }}>Change password</Button>
                  <Button onClick={() => { void ds.regenerateRecoveryKey().then((key) => setRecoveryKey(key)).catch((e) => setMessage(String(e))); }}>Regenerate recovery key</Button>
                  {recoveryKey && <pre className="break-all rounded-xl bg-lavender p-3 text-xs">{recoveryKey}</pre>}
                </div>
              </Card>
              <Card>
                <h2 className="mb-3 text-xl font-semibold">Backup</h2>
                <Button onClick={() => { void ds.exportBackup().then((text) => download('memoirly-local-backup.json', text)).catch((e) => setMessage(String(e))); }}>Export encrypted backup</Button>
                <div className="mt-3"><Label htmlFor="backup-file">Import backup</Label><input id="backup-file" type="file" accept="application/json" onChange={(e) => void importFile(e)} /></div>
                <div className="mt-2"><Label htmlFor="backup-password">Backup password</Label><Input id="backup-password" type="password" value={importPassword} onChange={(e) => setImportPassword(e.target.value)} /></div>
                <div className="mt-2 flex gap-2"><Button onClick={() => void previewImport()}>Preview</Button>{preview && <Button onClick={() => void runImport()}>Import now</Button>}</div>
                {preview && <p className="mt-2 text-sm">Add {preview.added}, change {preview.changed}, skip {preview.skippedNewer} newer entries.</p>}
                <Button className="mt-3 bg-lavender text-ink" onClick={() => { void ds.exportReadable().then((entries: Entry[]) => download('memoirly-local-readable.json', JSON.stringify(entries, null, 2))).catch((e) => setMessage(String(e))); }}>Export as readable text</Button>
                <p className="mt-1 text-xs text-red-600">Readable export contains plaintext. Anyone with the file can read your diary.</p>
              </Card>
              <Card>
                <h2 className="mb-3 text-xl font-semibold">App</h2>
                <p className="text-sm text-muted">Auto-lock after inactivity</p>
                <select value={autoLockMinutes} onChange={(e) => { const n = Number(e.target.value); setAutoLockMinutes(n); localStorage.setItem('memoirly-auto-lock-minutes', String(n)); }} className="rounded-xl border p-2">
                  {[1, 5, 15, 30, 60].map((n) => <option key={n} value={n}>{n} min</option>)}
                </select>
                <div className="mt-3"><Button onClick={() => window.open(RELEASES_URL, '_blank')}>View releases on GitHub</Button></div>
                <div className="mt-4"><Label htmlFor="delete-confirm">Delete vault (type DELETE and enter password)</Label><Input id="delete-confirm" value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} /><Input aria-label="Delete password" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} /><Button className="mt-2" disabled={deleteConfirm !== 'DELETE'} onClick={() => { void ds.unlock(deletePassword).then(() => { ds.wipe(); setScreen('create'); setMessage('Vault deleted.'); }).catch((e) => setMessage(String(e))); }}>Delete vault</Button></div>
                <p
                  className="mt-6 cursor-pointer text-xs text-muted"
                  onPointerDown={() => { pressTimer.current = window.setTimeout(() => void runDiagnostics().then(() => setScreen('diagnostics')), 800); }}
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
        </>
      )}
    </div>
  );
}
