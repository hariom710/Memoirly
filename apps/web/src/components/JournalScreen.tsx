import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NewEntryInput } from '@memoirly/vault';
import type { JournalFilters, JournalRecord, JournalRevision, JournalSource } from '../lib/journal-source.js';
import { todayKey } from '../lib/date.js';
import { entrySummary, emotionalTone, suggestedTags, RankingIndex, isFresh, languageCompatibility } from '../lib/nlp-runtime.js';
import { isNlpEnabled } from '../lib/nlp-settings.js';
import type { ToneResult, LanguageResult } from '../lib/nlp-runtime.js';
import { CONTENT_FORMAT } from '../lib/markdown.js';
import { BUILT_IN_TEMPLATES, type JournalTemplate } from '../lib/templates.js';
import { Button, Card, ConfirmDelete, Input, Label } from './ui.js';
import { RichTextEditor } from './RichTextEditor.js';
import { AttachmentUpload } from './AttachmentUpload.js';
import { AttachmentGallery, AttachmentPreviewDialog, AudioRecorder, type AttachmentItem } from './AttachmentPreview.js';
import { AttachmentManager } from './AttachmentManager.js';
import { AnnualWrapped } from './AnnualWrapped.js';
import { MemoryBook } from './MemoryBook.js';
import { attachmentCategory, downloadAttachment, formatBytes } from '../lib/attachments.js';
import { recordAction } from '../lib/action-history.js';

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
  attachments: string[];
  /** Ids uploaded in this editor session but not yet associated with a saved entry. */
  pending: string[];
}

/** Reconstruct the editable input from a stored record for reversible edits. */
function inputFromRecord(record?: JournalRecord): NewEntryInput | null {
  if (!record) return null;
  return {
    title: record.title ?? '',
    content: record.content ?? '',
    contentFormat: record.contentFormat ?? CONTENT_FORMAT,
    food: record.food ?? '',
    tags: record.tags ?? [],
    category: record.category ?? '',
    mood: record.mood ?? '',
    favourite: record.favourite ?? false,
    pinned: record.pinned ?? false,
    attachments: record.attachments ?? [],
  };
}

const WRITING_PREFS = 'memoirly-writing-prefs';
interface WritingPrefs { width: 'narrow' | 'normal' | 'wide'; fontSize: number; showWords: boolean; lineSpacing: number }
function loadWritingPrefs(): WritingPrefs {
  const fallback: WritingPrefs = { width: 'normal', fontSize: 16, showWords: true, lineSpacing: 1.5 };
  try { const raw = localStorage.getItem(WRITING_PREFS); return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<WritingPrefs>) } : fallback; }
  catch { return fallback; }
}
function saveWritingPrefs(value: WritingPrefs): void {
  try { localStorage.setItem(WRITING_PREFS, JSON.stringify(value)); } catch { /* ignore */ }
}

/** Shared by server-mode web and local/desktop mode; all work happens through JournalSource. */
export function JournalScreen({ source, trackerSource, collectionSource }: { source: JournalSource; trackerSource?: import('../lib/trackers.js').TrackerSource; collectionSource?: import('../lib/collection-source.js').CollectionSource }) {
  const [message, setMessage] = useState('');
  const [journal, setJournal] = useState<JournalRecord[]>([]);
  const [date, setDate] = useState(todayKey());
  const [filters, setFilters] = useState<JournalFilters>({});
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [revisions, setRevisions] = useState<JournalRevision[]>([]);
  const [trash, setTrash] = useState<JournalRecord[]>([]);
  const [templates, setTemplates] = useState<JournalTemplate[]>([]);
  const [templateEditor, setTemplateEditor] = useState<{ id?: string; name: string; body: string; version?: number } | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [width, setWidth] = useState<WritingPrefs['width']>(() => loadWritingPrefs().width);
  const [fontSize, setFontSize] = useState(() => loadWritingPrefs().fontSize);
  const [lineSpacing, setLineSpacing] = useState(() => loadWritingPrefs().lineSpacing);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [restoreRevision, setRestoreRevision] = useState<JournalRevision | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [showWords, setShowWords] = useState(() => loadWritingPrefs().showWords);
  const [saveStatus, setSaveStatus] = useState('Saved');
  const [entryAttachments, setEntryAttachments] = useState<Record<string, AttachmentItem[]>>({});
  const [preview, setPreview] = useState<{ items: AttachmentItem[]; index: number } | null>(null);
  const [showManager, setShowManager] = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([]);
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  const [editingTags, setEditingTags] = useState('');
  const [tone, setTone] = useState<ToneResult | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [related, setRelated] = useState<{ label: string; id: string; score: number }[] | null>(null);
  const [relatedForId, setRelatedForId] = useState<string | null>(null);
  const [languageResult, setLanguageResult] = useState<LanguageResult | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);
  const [confirmTemplateDelete, setConfirmTemplateDelete] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSeq = useRef(0);
  const savingRef = useRef(false);
  const refresh = useCallback(() => {
    const seq = ++refreshSeq.current;
    source.listEntries()
      .then(async (entries) => {
        const all = entries.some((entry) => (entry.attachments ?? []).length > 0)
          ? await source.listAttachments() : [];
        if (seq !== refreshSeq.current) return;
        setJournal(entries);
        setLoading(false);
        const map: Record<string, AttachmentItem[]> = {};
        for (const entry of entries) {
          const ids = entry.attachments ?? [];
          if (!ids.length) continue;
          map[entry.id] = all.filter((item) => ids.includes(item.id));
        }
        setEntryAttachments(map);
      })
      .catch((error) => { if (seq === refreshSeq.current) setMessage(String(error)); });
  }, [source]);

  useEffect(() => { refresh(); }, [source, refresh]);

  // Vault-scoped, in-memory ranking index. Rebuilt on every change to the
  // decrypted entry set (edits, deletions, restoration, vault switching).
  const rankingIndex = useMemo(() => new RankingIndex(journal), [journal]);
  // Transient NLP results must never survive a vault/source change.
  useEffect(() => {
    setTagSuggestions([]);
    setShowTagSuggestions(false);
    setTone(null);
    setSummary(null);
    setRelated(null);
    setRelatedForId(null);
    setLanguageResult(null);
  }, [source]);

  // Tag suggestions from actual entry content; manually entered tags are kept.
  useEffect(() => {
    if (!isNlpEnabled('tags') || !editingTags) { setTagSuggestions([]); return; }
    const result = suggestedTags(editor?.content ?? '', editor?.tagsText.split(',').map((t) => t.trim()).filter(Boolean) ?? [], 5);
    if (result && isFresh(result)) {
      setTagSuggestions(result.value);
      setShowTagSuggestions(true);
    }
  }, [editingTags, editor?.content, editor?.tagsText]);

  useEffect(() => {
    source.templates.list()
      .then((custom) => setTemplates([...BUILT_IN_TEMPLATES, ...custom]))
      .catch((error) => setMessage(String(error)));
  }, [source]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFocus((current) => !current);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'Escape') {
        setFocus(false);
        setShortcutsOpen(false);
      }
    };
    const onFullscreenChange = () => { if (!document.fullscreenElement) setFocus(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  useEffect(() => { saveWritingPrefs({ width, fontSize, showWords, lineSpacing }); }, [width, fontSize, showWords, lineSpacing]);

  useEffect(() => {
    if (!focus) return;
    void document.documentElement.requestFullscreen?.().catch(() => { /* WebView may not support it */ });
  }, [focus]);

  const exitFocus = () => {
    setFocus(false);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  };

  const startNew = () => setEditor({
    title: '', content: '', food: '', tagsText: '', category: '', mood: '', favourite: false, pinned: false, attachments: [], pending: [],
  });

  useEffect(() => {
    const quickCreate = (event: Event) => {
      if ((event as CustomEvent<{ kind: string }>).detail?.kind === 'journal') startNew();
    };
    window.addEventListener('memoirly-quick-create', quickCreate);
    return () => window.removeEventListener('memoirly-quick-create', quickCreate);
  });

  const startEdit = (entry: JournalRecord) => setEditor({
    id: entry.id,
    title: entry.title ?? '',
    content: entry.content ?? '',
    food: entry.food ?? '',
    tagsText: (entry.tags ?? []).join(', '),
    category: entry.category ?? '',
    mood: entry.mood ?? '',
    favourite: entry.favourite ?? false,
    pinned: entry.pinned ?? false,
    attachments: entry.attachments ?? [],
    pending: [],
  });

  const discardEditor = () => {
    // Remove only attachments uploaded inside this editor session.
    for (const id of editor?.pending ?? []) void source.deleteAttachment(id).catch(() => {});
    setEditor(null);
  };

  const saveEditor = async () => {
    if (!editor || savingRef.current) return;
    savingRef.current = true;
    const attachments = [...editor.attachments, ...editor.pending];
    const input: NewEntryInput = {
      title: editor.title,
      content: editor.content,
      contentFormat: CONTENT_FORMAT,
      food: editor.food,
      tags: editor.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean),
      category: editor.category,
      mood: editor.mood,
      favourite: editor.favourite,
      pinned: editor.pinned,
      attachments,
    };
    const editId = editor.id;
    const before = editId ? inputFromRecord(journal.find((entry) => entry.id === editId)) : null;
    try {
      setSaveStatus('Saving…');
      let savedId = editId;
      if (editId) await source.updateEntry(editId, input);
      else savedId = (await source.createEntry(date, input)).id;
      // Record only after the durable write succeeded.
      if (editId && before) {
        recordAction({
          label: 'Journal entry updated',
          undo: async () => { await source.updateEntry(editId, before); refresh(); },
          redo: async () => { await source.updateEntry(editId, input); refresh(); },
        });
      } else if (savedId) {
        // A creation is reversed by a reversible soft-delete, never a hard delete.
        let trashKey = '';
        recordAction({
          label: 'Journal entry created',
          undo: async () => { trashKey = await source.moveToTrash(savedId); refresh(); },
          redo: async () => { await source.restoreFromTrash(trashKey); refresh(); },
        });
      }
      setEditor(null);
      setSaveStatus('Saved');
      setMessage('Entry saved.');
      refresh();
    } catch (error) {
      setSaveStatus('Error');
      setMessage(String(error));
    } finally {
      savingRef.current = false;
    }
  };

  const trashEntry = async (entry: JournalRecord) => {
    try {
      let trashKey = await source.moveToTrash(entry.id);
      recordAction({
        label: 'Entry deleted',
        toast: true,
        targets: [entry.id],
        undo: async () => { await source.restoreFromTrash(trashKey); refresh(); },
        // Redo re-applies the soft-delete and refreshes the key for the next undo.
        redo: async () => { trashKey = await source.moveToTrash(entry.id); refresh(); },
      });
      setMessage('Entry moved to trash.');
      refresh();
    } catch (error) { setMessage(String(error)); }
  };

  const restoreEntry = async (item: JournalRecord) => {
    try {
      const restored = await source.restoreFromTrash(item.id);
      let trashKey = item.id;
      recordAction({
        label: 'Entry restored',
        targets: [restored.id],
        undo: async () => { trashKey = await source.moveToTrash(restored.id); refresh(); },
        redo: async () => { await source.restoreFromTrash(trashKey); refresh(); },
      });
      setMessage('Entry restored.');
      setTrash([]);
      refresh();
    } catch (error) { setMessage(String(error)); }
  };

  // deprecated: use setRestoreRevision + ConfirmRestoreRevision instead

  const bulkRestoreRevision = async (revision: JournalRevision) => {
    try {
      const before = inputFromRecord(journal.find((entry) => entry.id === revision.entry.id));
      await source.restoreRevision(revision.entry.id, revision.id);
      recordAction({
        label: 'Revision restored',
        undo: async () => {
          if (before) await source.updateEntry(revision.entry.id, before);
          refresh();
        },
        redo: async () => { await source.restoreRevision(revision.entry.id, revision.id); refresh(); },
      });
      setMessage('Revision restored.');
      setRevisions([]);
      setRestoreRevision(null);
      refresh();
    } catch (error) { setMessage(String(error)); setRestoreRevision(null); }
  };

  const removeAttachment = async (item: AttachmentItem, ownerId?: string) => {
    await source.moveAttachmentToTrash(item.id);
    if (ownerId) {
      await source.updateEntry(ownerId, { attachments: (entryAttachments[ownerId] ?? []).map((a) => a.id).filter((id) => id !== item.id) });
      refresh();
    }
    setMessage(`“${item.value.name}” moved to attachment trash.`);
  };

  const removeFromEditor = (id: string) => {
    if (!editor) return;
    void source.deleteAttachment(id).catch(() => {});
    setEditor({ ...editor, attachments: editor.attachments.filter((a) => a !== id), pending: editor.pending.filter((a) => a !== id) });
  };

  const runSearch = () => {
    const seq = ++refreshSeq.current;
    if (isNlpEnabled('search')) {
      const query = (filters.query ?? '').trim();
      const result = rankingIndex.rankedSearch(query, 50);
      if (result && isFresh(result)) {
        if (!query) { refresh(); return; }
        const ids = new Set(result.value.map((item) => item.id));
        // Keep the existing structural filters from the source, then order by BM25 score.
        source.queryEntries({ ...filters, query: undefined })
          .then((entries) => {
            if (seq !== refreshSeq.current) return;
            const allowed = new Set(entries.map((entry) => entry.id));
            const ordered = result.value
              .filter((item) => allowed.has(item.id) && ids.has(item.id))
              .map((item) => entries.find((entry) => entry.id === item.id))
              .filter((entry): entry is JournalRecord => Boolean(entry));
            setJournal(ordered);
          })
          .catch((error) => { if (seq === refreshSeq.current) setMessage(String(error)); });
        return;
      }
    }
    source.queryEntries(filters)
      .then((entries) => { if (seq === refreshSeq.current) setJournal(entries); })
      .catch((error) => { if (seq === refreshSeq.current) setMessage(String(error)); });
  };
  const clearFilters = () => { setFilters({}); setRelated(null); setRelatedForId(null); refresh(); };

  const runLanguageCheck = () => {
    if (!editor) return;
    const result = languageCompatibility(editor.content);
    if (result && isFresh(result)) setLanguageResult(result.value);
  };

  const runTone = () => {
    if (!editor) return;
    const result = emotionalTone(editor.content);
    if (result && isFresh(result)) setTone(result.value);
  };

  const runSummary = (text: string) => {
    const result = entrySummary(text);
    if (result && isFresh(result)) setSummary(result.value);
  };

  const runRelated = (entry: JournalRecord) => {
    const result = rankingIndex.relatedMemories(entry.id, 5);
    if (!result) return;
    if (!isFresh(result)) return;
    const ordered = result.value
      .map((item) => ({ item, entry: journal.find((candidate) => candidate.id === item.id) }))
      .filter((row) => row.entry)
      .map((row) => ({ id: row.item.id, label: row.entry!.title || row.entry!.date || row.item.id, score: row.item.score }));
    setRelated(ordered);
    setRelatedForId(entry.id);
  };

  const addTagSuggestion = (tag: string) => {
    if (!editor) return;
    const current = editor.tagsText.split(',').map((t) => t.trim()).filter(Boolean);
    if (current.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
    setEditingTags([...current, tag].join(', '));
    setEditor({ ...editor, tagsText: [...current, tag].join(', ') });
    setTagSuggestions((existing) => existing.filter((candidate) => candidate.toLowerCase() !== tag.toLowerCase()));
  };

  const saveSummary = async () => {
    if (!summary) return;
    try {
      await source.createEntry(todayKey(), {
        title: 'Summary',
        content: summary,
        contentFormat: CONTENT_FORMAT,
        food: '',
        tags: ['summary'],
        category: '',
        mood: '',
        favourite: false,
        pinned: false,
        attachments: [],
      });
      setMessage('Summary saved as a new encrypted entry.');
      refresh();
    } catch (error) { setMessage(String(error)); }
  };

  const useTemplate = (template: JournalTemplate) => {
    setEditor({
      title: template.name, content: template.body,
      food: '', tagsText: '', category: '', mood: '', favourite: false, pinned: false, attachments: [], pending: [],
    });
    setPreviewTemplate(null);
    setMessage(`Template “${template.name}” loaded. Edit it before saving.`);
  };

  const saveTemplate = async () => {
    if (!templateEditor) return;
    try {
      await source.templates.save(templateEditor);
      setTemplateEditor(null);
      setMessage('Template saved encrypted.');
      source.templates.list().then((custom) => setTemplates([...BUILT_IN_TEMPLATES, ...custom])).catch(() => {});
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-6">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted" data-testid="journal-save-status">{saveStatus}</span>
        <div className="flex gap-2">
          <Button aria-label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}>Shortcuts</Button>
          <Button aria-label={focus ? 'Exit focus mode' : 'Focus mode'} onClick={() => (focus ? exitFocus() : setFocus(true))}>
            {focus ? 'Exit focus mode (Esc)' : 'Focus mode (Ctrl+Shift+F)'}
          </Button>
        </div>
      </div>
      {shortcutsOpen && (
        <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="m-glass fixed inset-0 z-50 flex items-center justify-center p-6" onClick={() => setShortcutsOpen(false)}>
          <Card className="m-floating w-full max-w-md p-6" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
            <h2 className="m-title mb-4">Keyboard shortcuts</h2>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between"><span>Focus writing mode</span><kbd className="rounded-lg bg-lavender px-2 py-1">Ctrl/Cmd + Shift + F</kbd></li>
              <li className="flex justify-between"><span>Exit focus / close dialog</span><kbd className="rounded-lg bg-lavender px-2 py-1">Esc</kbd></li>
              <li className="flex justify-between"><span>Search entries</span><kbd className="rounded-lg bg-lavender px-2 py-1">Ctrl/Cmd + K</kbd></li>
            </ul>
            <Button className="mt-5" onClick={() => setShortcutsOpen(false)}>Done</Button>
          </Card>
        </div>
      )}
      {focus && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
          <label className="flex items-center gap-2">Width
            <select aria-label="Writing width" value={width} onChange={(e) => setWidth(e.target.value as typeof width)} className="rounded-xl border p-1">
              <option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option>
            </select>
          </label>
          <label className="flex items-center gap-2">Font size
            <input aria-label="Font size" type="number" min={12} max={28} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-20 rounded-xl border p-1" />
          </label>
          <label className="flex items-center gap-2">Line spacing
            <select aria-label="Line spacing" value={lineSpacing} onChange={(e) => setLineSpacing(Number(e.target.value))} className="rounded-xl border p-1">
              <option value={1.35}>Compact</option><option value={1.5}>Default</option><option value={1.75}>Relaxed</option><option value={2}>Generous</option>
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showWords} onChange={(e) => setShowWords(e.target.checked)} /> Show word count</label>
        </div>
      )}
      {!focus && (
      <>
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Label htmlFor="journal-date">Date</Label>
            <input id="journal-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border p-2" />
            <Button onClick={startNew}>New entry</Button>
            <Button className="bg-lavender text-ink" onClick={() => setShowManager((current) => !current)}>Manage attachments</Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Input ref={searchRef} aria-label="Search entries" placeholder="Search decrypted entries…" value={filters.query ?? ''} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
            <Input aria-label="Tag filter" placeholder="Tag" value={filters.tag ?? ''} onChange={(e) => setFilters({ ...filters, tag: e.target.value })} />
            <Input aria-label="Category filter" placeholder="Category" value={filters.category ?? ''} onChange={(e) => setFilters({ ...filters, category: e.target.value })} />
            <Input aria-label="Mood filter" placeholder="Mood" value={filters.mood ?? ''} onChange={(e) => setFilters({ ...filters, mood: e.target.value })} />
            <div><Label htmlFor="filter-from">From</Label><input id="filter-from" type="date" value={filters.from ?? ''} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="w-full rounded-xl border p-2" /></div>
            <div><Label htmlFor="filter-to">To</Label><input id="filter-to" type="date" value={filters.to ?? ''} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="w-full rounded-xl border p-2" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filters.favouritesOnly} onChange={(e) => setFilters({ ...filters, favouritesOnly: e.target.checked })} /> Favourites only</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filters.pinnedOnly} onChange={(e) => setFilters({ ...filters, pinnedOnly: e.target.checked })} /> Pinned only</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!filters.includeTrash} onChange={(e) => setFilters({ ...filters, includeTrash: e.target.checked })} /> Include trash</label>
            <div>
              <Label htmlFor="sort-by">Sort by</Label>
              <select id="sort-by" value={filters.sortBy ?? 'updated'} onChange={(e) => setFilters({ ...filters, sortBy: e.target.value as JournalFilters['sortBy'] })} className="w-full rounded-xl border p-2">
                <option value="updated">Modification date</option><option value="created">Creation date</option><option value="title">Title</option><option value="words">Word count</option>
              </select>
            </div>
            <div>
              <Label htmlFor="sort-dir">Direction</Label>
              <select id="sort-dir" value={filters.sortDir ?? 'desc'} onChange={(e) => setFilters({ ...filters, sortDir: e.target.value as JournalFilters['sortDir'] })} className="w-full rounded-xl border p-2">
                <option value="desc">Newest / highest first</option><option value="asc">Oldest / lowest first</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button onClick={runSearch}>Search</Button>
            <Button className="bg-lavender text-ink" onClick={clearFilters}>Clear all filters</Button>
          </div>
        </Card>

        {showManager && <AttachmentManager source={source} />}

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Highlights &amp; export</h2>
            <Button onClick={() => setShowHighlights(!showHighlights)}>{showHighlights ? 'Hide' : 'Show'} Annual Wrapped &amp; Memory Book</Button>
          </div>
          {showHighlights && (
            <div className="space-y-4">
              <AnnualWrapped entries={journal} source={trackerSource} attachmentSource={() => source.listAttachments()} />
              <MemoryBook entries={journal} source={source} collectionSource={collectionSource} />
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">Templates</h2>
            <Button onClick={() => setTemplateEditor({ name: '', body: '' })}>New template</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {templates.map((template) => (
              <div key={template.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-2 text-sm">
                <span className="font-medium">{template.name}</span>
                <Button className="px-2 py-1 text-xs" onClick={() => setPreviewTemplate(previewTemplate === template.id ? null : template.id)}>Preview template</Button>
                <Button className="px-2 py-1 text-xs" onClick={() => useTemplate(template)}>Use template</Button>
                {!template.builtIn && (
                  <>
                    <Button className="px-2 py-1 text-xs" onClick={() => setTemplateEditor({ id: template.id, name: template.name, body: template.body, version: template.version })}>Edit template</Button>
                    <Button className="px-2 py-1 text-xs bg-lavender text-ink" onClick={() => setConfirmTemplateDelete(template.id)}>Delete template</Button>
                  </>
                )}
              </div>
            ))}
          </div>
          {confirmTemplateDelete && (
            <ConfirmDelete
              message={`Delete template “${templates.find((t) => t.id === confirmTemplateDelete)?.name ?? ''}”?`}
              confirmLabel="Confirm delete"
              onCancel={() => setConfirmTemplateDelete(null)}
              onConfirm={() => {
                void source.templates.remove(confirmTemplateDelete).then(() => {
                  setMessage('Template deleted.');
                  setConfirmTemplateDelete(null);
                  source.templates.list().then((custom) => setTemplates([...BUILT_IN_TEMPLATES, ...custom])).catch(() => {});
                }).catch((e) => setMessage(String(e)));
              }}
            />
          )}
          {previewTemplate && <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-lavender p-3 text-xs">{templates.find((t) => t.id === previewTemplate)?.body}</pre>}
          {templateEditor && (
            <div className="mt-3 space-y-3 rounded-xl border p-3">
              <div><Label htmlFor="template-name">Template name</Label><Input id="template-name" value={templateEditor.name} onChange={(e) => setTemplateEditor({ ...templateEditor, name: e.target.value })} /></div>
              <div><Label htmlFor="template-body">Template body</Label><textarea id="template-body" className="h-32 w-full rounded-xl border p-3 font-mono text-xs" value={templateEditor.body} onChange={(e) => setTemplateEditor({ ...templateEditor, body: e.target.value })} /></div>
              <div className="flex gap-2">
                <Button onClick={() => void saveTemplate()}>Save template</Button>
                <Button className="bg-lavender text-ink" onClick={() => setTemplateEditor(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 text-xl font-semibold">Entries</h2>
          {loading && <p role="status" className="text-sm text-muted">Loading entries…</p>}
          {!loading && journal.length === 0 && <p className="text-sm text-muted">No entries yet.</p>}
          <div className="space-y-3">
            {journal.map((entry) => {
              const items = entryAttachments[entry.id] ?? [];
              return (
                <div key={entry.id} className="rounded-xl border border-black/5 p-4 transition hover:shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">{entry.title || 'Untitled'}</strong>
                    <span className="text-xs text-muted">{entry.date}</span>
                    {entry.favourite && <span aria-label="Favourite">★</span>}
                    {entry.pinned && <span aria-label="Pinned">↑</span>}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{entry.content != null ? entry.content.slice(0, 200) : ''}</p>
                  {(entry.tags?.length ?? 0) > 0 && <p className="mt-1 text-xs text-muted">{entry.tags!.join(', ')}</p>}
                  {items.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <AttachmentGallery items={items} onOpen={(index) => setPreview({ items, index })} onRemove={(item) => void removeAttachment(item, entry.id)} />
                      <ul className="flex flex-wrap gap-2">
                        {items.filter((i) => attachmentCategory(i.value.mimeType) !== 'image').map((item) => (
                          <li key={item.id} className="flex items-center gap-2 rounded-xl border border-black/5 bg-surface/60 px-3 py-2 text-xs">
                            <span className="font-medium">{attachmentCategory(item.value.mimeType).toUpperCase()}</span>
                            <span className="max-w-32 truncate" title={item.value.name}>{item.value.name}</span>
                            <span className="text-muted">{formatBytes(item.value.sizeBytes)}</span>
                            <button type="button" className="text-brand hover:underline" onClick={() => {
                              const category = attachmentCategory(item.value.mimeType);
                              if (category === 'pdf' || category === 'audio') setPreview({ items, index: items.indexOf(item) });
                              else void downloadAttachment(source, item.id, item.value.name, item.value.mimeType);
                            }}>{attachmentCategory(item.value.mimeType) === 'document' ? 'Download' : 'Preview'}</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={() => startEdit(entry)}>Edit</Button>
                    <Button onClick={() => { void source.listRevisions(entry.id).then(setRevisions).catch((e) => setMessage(String(e))); }}>History</Button>
                    {isNlpEnabled('related') && <Button onClick={() => runRelated(entry)}>Related memories</Button>}
                    {isNlpEnabled('summaries') && <Button onClick={() => runSummary(entry.content ?? '')}>Summarize</Button>}
                    <Button className="bg-lavender text-ink" onClick={() => void trashEntry(entry)}>Move to trash</Button>
                  </div>
                  {related && relatedForId === entry.id && related.length > 0 && (
                    <div className="mt-3 rounded-xl border border-black/5 bg-lavender/40 p-3 text-sm" data-testid="related-memories">
                      <div className="flex items-center gap-2"><strong>Related memories</strong><Button className="px-2 py-1 text-xs" onClick={() => { setRelated(null); setRelatedForId(null); }}>Dismiss</Button></div>
                      <ul className="mt-1 space-y-1">
                        {related.map((item) => (
                          <li key={item.id} className="flex items-center justify-between gap-2">
                            <span className="truncate">{item.label}</span>
                            <Button className="px-2 py-1 text-xs" onClick={() => { const found = journal.find((candidate) => candidate.id === item.id); if (found) startEdit(found); }}>Open</Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {revisions.length > 0 && (
          <Card className="p-5">
            <h2 className="mb-3 text-xl font-semibold">Revision history</h2>
            <div className="space-y-2">
              {revisions.map((revision) => {
                return (
                  <div key={revision.id} className="flex items-center gap-3 rounded-xl border p-2 text-sm">
                    <span className="text-muted">{new Date(revision.savedAt).toLocaleString()}</span>
                    <span className="truncate ml-3" title={revision.entry.content ?? ''}>
                      {revision.entry.content?.slice(0, 80) ?? ''}{revision.entry.content && revision.entry.content.length > 80 && '…'}
                    </span>
                    <Button
                      className="bg-lavender text-ink text-xs px-2 py-1 rounded"
                      onClick={() => setRestoreRevision(revision)}
                    >
                      Restore
                    </Button>
                  </div>
                );
              })}
            </div>
            {restoreRevision && (
              <ConfirmRestoreRevision
                _revision={restoreRevision}
                onConfirm={() => void bulkRestoreRevision(restoreRevision)}
                onCancel={() => setRestoreRevision(null)}
              />
            )}
          </Card>
        )}

        <Card className="p-5">
          <h2 className="mb-3 text-xl font-semibold">Encrypted trash</h2>
          <Button onClick={() => { void source.listTrash().then(setTrash).catch((e) => setMessage(String(e))); }}>Refresh trash</Button>
          <div className="mt-2 space-y-2">
            {trash.map((item) => (
              <Fragment key={item.id}>
              <div className="flex items-center gap-3 rounded-xl border p-2 text-sm">
                <span className="truncate">{item.title != null ? item.title : ''} {item.content != null ? item.content.slice(0, 40) : ''}</span>
                <Button onClick={() => void restoreEntry(item)}>Restore</Button>
                <Button className="bg-lavender text-ink" onClick={() => setConfirmPurge(item.id)}>Delete forever</Button>
              </div>
              {confirmPurge === item.id && (
                <ConfirmDelete
                  message={`Permanently delete “${item.title ?? 'Untitled'}”?`}
                  onCancel={() => setConfirmPurge(null)}
                  onConfirm={() => {
                    void source.permanentlyDeleteTrash(item.id).then(() => { setMessage('Deleted permanently.'); setConfirmPurge(null); setTrash([]); }).catch((e) => setMessage(String(e)));
                  }}
                />
              )}
              </Fragment>
            ))}
          </div>
        </Card>
      </>
      )}

      {editor && (
        <Card className={`p-5 ${focus ? (width === 'narrow' ? 'mx-auto max-w-2xl' : width === 'wide' ? 'max-w-none' : 'mx-auto max-w-4xl') : ''}`}>
          <div style={focus ? { fontSize, lineHeight: lineSpacing } : undefined}>
          <h2 className="mb-3 text-xl font-semibold">{editor.id ? 'Edit entry' : 'New entry'}</h2>
          <div className="space-y-3">
            <div><Label htmlFor="entry-title">Title</Label><Input id="entry-title" value={editor.title} onChange={(e) => setEditor({ ...editor, title: e.target.value })} /></div>
            <RichTextEditor value={editor.content} onChange={(content) => setEditor({ ...editor, content })} />
            <div><Label htmlFor="entry-tags">Tags (comma separated)</Label>
              <Input
                id="entry-tags"
                value={editor.tagsText}
                onChange={(e) => setEditor({ ...editor, tagsText: e.target.value })}
                onFocus={() => setEditingTags(editor.tagsText)}
                onBlur={() => setShowTagSuggestions(false)}
              />
              {showTagSuggestions && tagSuggestions.length > 0 && (
                <div className="mt-2 rounded-xl border border-black/5 bg-surface/40 p-2 text-xs" data-testid="tag-suggestions">
                  <span className="mr-2 text-muted">Suggested tags (click to add):</span>
                  {tagSuggestions.map((tag) => (
                    <Button
                      key={tag}
                      className="mr-1 px-2 py-1 text-xs"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => addTagSuggestion(tag)}
                    >{tag}</Button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <div><Label htmlFor="entry-category">Category</Label><Input id="entry-category" value={editor.category} onChange={(e) => setEditor({ ...editor, category: e.target.value })} /></div>
              <div><Label htmlFor="entry-mood">Mood</Label><Input id="entry-mood" value={editor.mood} onChange={(e) => setEditor({ ...editor, mood: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.favourite} onChange={(e) => setEditor({ ...editor, favourite: e.target.checked })} /> Favourite</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.pinned} onChange={(e) => setEditor({ ...editor, pinned: e.target.checked })} /> Pinned</label>
            <div className="rounded-2xl border border-black/5 bg-surface/40 p-4">
              <AttachmentUpload
                source={source}
                onAttach={(result) => setEditor((current) => current ? { ...current, pending: [...current.pending, result.id] } : current)}
                onError={(msg) => setMessage(msg)}
              />
              {[...editor.attachments, ...editor.pending].length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2" data-testid="editor-attachments">
                  {[...editor.attachments, ...editor.pending].map((id) => (
                    <li key={id} className="flex items-center gap-2 rounded-xl bg-lavender px-3 py-1 text-xs">
                      <span>Attachment {id.slice(0, 8)}</span>
                      <button type="button" aria-label="Remove attachment" className="text-danger" onClick={() => removeFromEditor(id)}>×</button>
                    </li>
                  ))}
                </ul>
              )}
              <AudioRecorder
                source={source}
                onSave={(result) => setEditor((current) => current ? { ...current, pending: [...current.pending, result.id] } : current)}
                onCancel={() => setMessage('Recording discarded.')}
              />
            </div>
            {showWords && <p className="text-xs text-muted">{source.wordCount({ date, content: editor.content, food: editor.food, updatedAt: '' })} words</p>}
            <div className="flex flex-wrap gap-2" data-testid="nlp-editor-actions">
              {isNlpEnabled('language') && <Button onClick={runLanguageCheck}>Check language</Button>}
              {isNlpEnabled('sentiment') && <Button onClick={runTone}>Emotional tone</Button>}
              {isNlpEnabled('summaries') && <Button onClick={() => runSummary(editor.content)}>Summarize</Button>}
              <Button onClick={() => void saveEditor()} disabled={saveStatus === 'Saving…'}>Save entry</Button>
              {editor.id && <Button onClick={() => { void source.saveDraft(date, { content: editor.content, title: editor.title }).then(() => setMessage('Draft saved encrypted.')).catch((e) => setMessage(String(e))); }}>Save draft</Button>}
              <Button className="bg-lavender text-ink" onClick={discardEditor}>Cancel</Button>
            </div>
            {languageResult && (
              <div className="mt-3 rounded-xl border border-black/5 bg-lavender/40 p-3 text-sm" data-testid="language-result">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Language: {languageResult.language}</strong>
                  <Button className="px-2 py-1 text-xs" onClick={() => setLanguageResult(null)}>Dismiss</Button>
                </div>
                <p className="mt-1 text-xs text-muted">{languageResult.note}</p>
              </div>
            )}
            {tone && (
              <div className="mt-3 rounded-xl border border-black/5 bg-lavender/40 p-3 text-sm" data-testid="tone-result">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Emotional tone: {tone.supported ? tone.classification : 'unavailable'}</strong>
                  {tone.supported && <span className="text-muted">(rough score {tone.compound.toFixed(2)})</span>}
                  <Button className="px-2 py-1 text-xs" onClick={() => setTone(null)}>Dismiss</Button>
                </div>
                <p className="mt-1 text-xs text-muted">{tone.note}</p>
              </div>
            )}
          </div>
          </div>
        </Card>
      )}
      {summary && (
        <Card className="p-5">
          <div className="rounded-xl border border-black/5 bg-lavender/40 p-3 text-sm" data-testid="summary-result">
            <div className="flex flex-wrap items-center gap-2">
              <strong>Summary</strong>
              <Button className="px-2 py-1 text-xs" onClick={() => void navigator.clipboard.writeText(summary)}>Copy</Button>
              <Button className="px-2 py-1 text-xs" onClick={() => void saveSummary()}>Save as encrypted entry</Button>
              <Button className="px-2 py-1 text-xs" onClick={() => setSummary(null)}>Dismiss</Button>
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{summary}</p>
            <p className="mt-1 text-xs text-muted">Only a copy is saved; the original entry is never changed.</p>
          </div>
        </Card>
      )}
      {preview && (
        <AttachmentPreviewDialog
          source={source}
          items={preview.items}
          index={preview.index}
          onClose={() => setPreview(null)}
          onNavigate={(index) => setPreview({ ...preview, index })}
          onDelete={(item) => void removeAttachment(item)}
        />
      )}
    </div>
  );
}

/** Confirmation dialog for restoring a single revision. */
function ConfirmRestoreRevision({ _revision, onConfirm, onCancel }: { _revision: JournalRevision; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="mt-3 rounded-xl border border-[color:var(--m-info)] bg-[color:var(--m-info-soft)] p-4 text-sm" role="alertdialog" aria-label="Confirm revision restoration">
      <p>Restore this revision as a new entry? This will create a new revision in the history.</p>
      <div className="mt-3 flex gap-2">
        <Button className="bg-info px-3 py-1 text-xs text-on-accent" onClick={onConfirm}>Restore</Button>
        <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
