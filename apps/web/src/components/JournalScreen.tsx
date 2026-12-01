import { useEffect, useState } from 'react';
import type { NewEntryInput } from '@memoirly/vault';
import type { JournalFilters, JournalRecord, JournalRevision, JournalSource } from '../lib/journal-source.js';
import { todayKey } from '../lib/date.js';
import { CONTENT_FORMAT } from '../lib/markdown.js';
import { BUILT_IN_TEMPLATES, type JournalTemplate } from '../lib/templates.js';
import { Button, Card, ErrorText, Input, Label } from './ui.js';
import { RichTextEditor } from './RichTextEditor.js';
import { AttachmentUpload } from './AttachmentUpload.js';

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
}

/** Shared by server-mode web and local/desktop mode; all work happens through JournalSource. */
export function JournalScreen({ source }: { source: JournalSource }) {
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
  const [width, setWidth] = useState<'narrow' | 'normal' | 'wide'>('normal');
  const [fontSize, setFontSize] = useState(16);
  const [showWords, setShowWords] = useState(true);
  const [saveStatus, setSaveStatus] = useState('Saved');

  const refresh = () => {
    source.listEntries().then(setJournal).catch((error) => setMessage(String(error)));
  };

  const refreshTemplates = () => {
    source.templates.list()
      .then((custom) => setTemplates([...BUILT_IN_TEMPLATES, ...custom]))
      .catch((error) => setMessage(String(error)));
  };

  useEffect(() => { refresh(); refreshTemplates(); }, [source]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setFocus((current) => !current);
      } else if (event.key === 'Escape') {
        setFocus(false);
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setFocus(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!focus) return;
    void document.documentElement.requestFullscreen?.().catch(() => { /* WebView may not support it */ });
  }, [focus]);

  const exitFocus = () => {
    setFocus(false);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  };

  const startNew = () => setEditor({
    title: '', content: '', food: '', tagsText: '', category: '', mood: '', favourite: false, pinned: false, attachments: [],
  });

  const startEdit = (entry: JournalRecord) => setEditor({
    id: entry.id,
    title: entry.title ?? '',
    content: entry.content,
    food: entry.food ?? '',
    tagsText: (entry.tags ?? []).join(', '),
    category: entry.category ?? '',
    mood: entry.mood ?? '',
    favourite: entry.favourite ?? false,
    pinned: entry.pinned ?? false,
    attachments: entry.attachments ?? [],
  });

  const saveEditor = async () => {
    if (!editor) return;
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
    };
    try {
      setSaveStatus('Saving…');
      if (editor.id) await source.updateEntry(editor.id, input);
      else await source.createEntry(date, input);
      setEditor(null);
      setSaveStatus('Saved');
      setMessage('Entry saved.');
      refresh();
    } catch (error) { setSaveStatus('Error'); setMessage(String(error)); }
  };

  const runSearch = () => {
    source.queryEntries(filters).then(setJournal).catch((error) => setMessage(String(error)));
  };

  const clearFilters = () => {
    setFilters({});
    refresh();
  };

  const useTemplate = (template: JournalTemplate) => {
    setEditor({
      title: template.name,
      content: template.body,
      food: '', tagsText: '', category: '', mood: '', favourite: false, pinned: false, attachments: [],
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
      refreshTemplates();
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-6">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted" data-testid="journal-save-status">{saveStatus}</span>
        <Button aria-label={focus ? 'Exit focus mode' : 'Focus mode'} onClick={() => (focus ? exitFocus() : setFocus(true))}>
          {focus ? 'Exit focus mode (Esc)' : 'Focus mode (Ctrl+Shift+F)'}
        </Button>
      </div>
      {focus && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
          <label className="flex items-center gap-2">
            Width
            <select aria-label="Writing width" value={width} onChange={(e) => setWidth(e.target.value as typeof width)} className="rounded-xl border p-1">
              <option value="narrow">Narrow</option>
              <option value="normal">Normal</option>
              <option value="wide">Wide</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            Font size
            <input aria-label="Font size" type="number" min={12} max={28} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-20 rounded-xl border p-1" />
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showWords} onChange={(e) => setShowWords(e.target.checked)} /> Show word count</label>
        </div>
      )}
      {!focus && (
      <>
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Label htmlFor="journal-date">Date</Label>
          <input id="journal-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border p-2" />
          <Button onClick={startNew}>New entry</Button>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Input aria-label="Search entries" placeholder="Search decrypted entries…" value={filters.query ?? ''} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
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
              <option value="updated">Modification date</option>
              <option value="created">Creation date</option>
              <option value="title">Title</option>
              <option value="words">Word count</option>
            </select>
          </div>
          <div>
            <Label htmlFor="sort-dir">Direction</Label>
            <select id="sort-dir" value={filters.sortDir ?? 'desc'} onChange={(e) => setFilters({ ...filters, sortDir: e.target.value as JournalFilters['sortDir'] })} className="w-full rounded-xl border p-2">
              <option value="desc">Newest / highest first</option>
              <option value="asc">Oldest / lowest first</option>
            </select>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <Button onClick={runSearch}>Search</Button>
          <Button className="bg-lavender text-ink" onClick={clearFilters}>Clear all filters</Button>
        </div>
      </Card>

      <Card>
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
                  <Button className="px-2 py-1 text-xs" onClick={() => setTemplateEditor({ name: `${template.name} copy`, body: template.body })}>Duplicate</Button>
                  <Button className="px-2 py-1 text-xs bg-lavender text-ink" onClick={() => { void source.templates.remove(template.id).then(() => { setMessage('Template deleted.'); refreshTemplates(); }).catch((e) => setMessage(String(e))); }}>Delete template</Button>
                </>
              )}
            </div>
          ))}
        </div>
        {previewTemplate && (
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-lavender p-3 text-xs">{templates.find((t) => t.id === previewTemplate)?.body}</pre>
        )}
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

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Entries</h2>
        {journal.length === 0 && <p className="text-sm text-muted">No entries yet.</p>}
        <div className="space-y-3">
          {journal.map((entry) => (
            <div key={entry.id} className="rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm">{entry.title || 'Untitled'}</strong>
                <span className="text-xs text-muted">{entry.date}</span>
                {entry.favourite && <span aria-label="Favourite">★</span>}
                {entry.pinned && <span aria-label="Pinned">↑</span>}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{entry.content.slice(0, 200)}</p>
              {(entry.tags?.length ?? 0) > 0 && <p className="mt-1 text-xs text-muted">{entry.tags!.join(', ')}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button onClick={() => startEdit(entry)}>Edit</Button>
                <Button onClick={() => { void source.listRevisions(entry.id).then(setRevisions).catch((e) => setMessage(String(e))); }}>History</Button>
                <Button onClick={() => { void source.moveToTrash(entry.id).then(() => { setMessage('Entry moved to trash.'); refresh(); }).catch((e) => setMessage(String(e))); }}>Move to trash</Button>
                {((entry.attachments ?? []).length > 0) && (
                  <Button className="text-brand" onClick={() => { setMessage(`Attachment count: ${(entry.attachments ?? []).length}`); }}>View attachments</Button>
                )}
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
                <Button onClick={() => { void source.restoreRevision(revision.entry.id, revision.id).then(() => { setMessage('Revision restored.'); setRevisions([]); refresh(); }).catch((e) => setMessage(String(e))); }}>Restore</Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-xl font-semibold">Encrypted trash</h2>
        <Button onClick={() => { void source.listTrash().then(setTrash).catch((e) => setMessage(String(e))); }}>Refresh trash</Button>
        <div className="mt-2 space-y-2">
          {trash.map((item) => (
            <div key={item.id} className="flex items-center gap-3 rounded-xl border p-2 text-sm">
              <span className="truncate">{item.title || item.content.slice(0, 40)}</span>
              <Button onClick={() => { void source.restoreFromTrash(item.id).then(() => { setMessage('Entry restored.'); setTrash([]); refresh(); }).catch((e) => setMessage(String(e))); }}>Restore</Button>
              <Button className="bg-lavender text-ink" onClick={() => { void source.permanentlyDeleteTrash(item.id).then(() => { setMessage('Deleted permanently.'); setTrash([]); }).catch((e) => setMessage(String(e))); }}>Delete forever</Button>
            </div>
          ))}
        </div>
      </Card>
      </>
      )}

      {editor && (
        <Card className={focus ? (width === 'narrow' ? 'mx-auto max-w-2xl' : width === 'wide' ? 'max-w-none' : 'mx-auto max-w-4xl') : ''}>
          <div style={focus ? { fontSize } : undefined}>
          <h2 className="mb-3 text-xl font-semibold">{editor.id ? 'Edit entry' : 'New entry'}</h2>
          <div className="space-y-3">
            <div><Label htmlFor="entry-title">Title</Label><Input id="entry-title" value={editor.title} onChange={(e) => setEditor({ ...editor, title: e.target.value })} /></div>
            <RichTextEditor value={editor.content} onChange={(content) => setEditor({ ...editor, content })} />
            <div><Label htmlFor="entry-tags">Tags (comma separated)</Label><Input id="entry-tags" value={editor.tagsText} onChange={(e) => setEditor({ ...editor, tagsText: e.target.value })} /></div>
            <div className="flex flex-wrap gap-3">
              <div><Label htmlFor="entry-category">Category</Label><Input id="entry-category" value={editor.category} onChange={(e) => setEditor({ ...editor, category: e.target.value })} /></div>
              <div><Label htmlFor="entry-mood">Mood</Label><Input id="entry-mood" value={editor.mood} onChange={(e) => setEditor({ ...editor, mood: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.favourite} onChange={(e) => setEditor({ ...editor, favourite: e.target.checked })} /> Favourite</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.pinned} onChange={(e) => setEditor({ ...editor, pinned: e.target.checked })} /> Pinned</label>
            {editor.attachments?.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {editor.attachments.map((attId) => (
                  <span key={attId} className="text-xs text-brand font-medium">Attachment</span>
                ))}
                <AttachmentUpload
                  dataSource={source as any}
                  onAttach={(id) => setEditor({ ...editor, attachments: [...(editor.attachments ?? []), id] })}
                  onError={(msg) => setMessage(msg)}
                />
              </div>
            )}
            {showWords && (
              <p className="text-xs text-muted">
                {source.wordCount({ date, content: editor.content, food: editor.food, updatedAt: '' })} words
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void saveEditor()}>Save entry</Button>
              {editor.id && <Button onClick={() => { void source.saveDraft(date, { content: editor.content, title: editor.title }).then(() => setMessage('Draft saved encrypted.')).catch((e) => setMessage(String(e))); }}>Save draft</Button>}
              <Button className="bg-lavender text-ink" onClick={() => setEditor(null)}>Cancel</Button>
            </div>
          </div>
          </div>
        </Card>
      )}
    </div>
  );
}