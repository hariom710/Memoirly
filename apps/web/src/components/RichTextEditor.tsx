/** Rich text editor – Tiptap based, with optional on-demand spelling support.
 * Markdown is the canonical, versioned format; rich mode is an editing view over it.
 */
import { Markdown } from '@tiptap/markdown';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import { sanitizeMarkdown } from '../lib/markdown.js';
import { Button } from './ui.js';
import { isNlpEnabled } from '../lib/nlp-settings.js';
import { useSecurityEpoch } from '../lib/lock-events.js';
import { nlpLanguage, spellingIssues, type SpellingIssue } from '../lib/nlp-runtime.js';

interface Props {
  value: string;
  onChange: (markdown: string) => void;
  label?: string;
}

type Mode = 'rich' | 'markdown';
interface LocatedIssue extends SpellingIssue { docFrom: number; docTo: number }

/** Markdown is the canonical, versioned format; rich mode is an editing view over it. */
export function RichTextEditor({ value, onChange, label = 'Journal content' }: Props) {
  const [mode, setMode] = useState<Mode>('rich');
  const [issues, setIssues] = useState<LocatedIssue[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [spellNote, setSpellNote] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const contentVersion = useRef(0);
  const [checkedVersion, setCheckedVersion] = useState(0);
  // A new editor instance drops its undo/redo history on lock or vault switch.
  const securityEpoch = useSecurityEpoch();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, underline: {} }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown,
    ],
    content: sanitizeMarkdown(value),
    contentType: 'markdown',
    editorProps: { attributes: { 'aria-label': label, class: 'prose-editor' } },
    onUpdate: ({ editor: current }) => { contentVersion.current++; onChange(current.getMarkdown()); },
  }, [securityEpoch]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || mode !== 'rich') return;
    if (editor.getMarkdown() !== value) {
      editor.commands.setContent(sanitizeMarkdown(value), { contentType: 'markdown', emitUpdate: false });
    }
  }, [editor, value, mode]);

  // Stored offsets only apply to the exact text that was checked. Clear them
  // whenever the document changes (typing, entry switch, vault switch).
  useEffect(() => {
    setIssues([]);
    setIgnored([]);
    setSpellNote(null);
  }, [value, securityEpoch]);

  // Explicit, on-demand check across the whole entry. Never automatic.
  const checkSpelling = () => {
    setSpellNote(null);
    if (!isNlpEnabled('spelling')) {
      setSpellNote('Spelling is off. Enable it in Settings › Writing assist.');
      setPanelOpen(true);
      return;
    }
    if (!editor) return;
    if (nlpLanguage(editor.getMarkdown()) !== 'en') {
      setSpellNote('Spelling support is English-only and could not confidently identify English. No check was run.');
      setPanelOpen(true);
      setIssues([]);
      return;
    }
    const located: LocatedIssue[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      for (const issue of spellingIssues(node.text)) {
        if (ignored.some((word) => word.toLowerCase() === issue.word.toLowerCase())) continue;
        located.push({ ...issue, docFrom: pos + issue.from, docTo: pos + issue.to });
      }
    });
    setIssues(located);
    setCheckedVersion(contentVersion.current);
    setActiveIndex(0);
    setPanelOpen(true);
  };

  const accept = (suggestion: string, issue: LocatedIssue) => {
    if (!editor) return;
    if (contentVersion.current !== checkedVersion) {
      // Text changed since the check; offsets are no longer trustworthy.
      setSpellNote('The entry changed since the check. Run spelling again.');
      setIssues([]);
      return;
    }
    // Tiptap chain commands are part of the document's undo history.
    editor.chain().focus().insertContentAt({ from: issue.docFrom, to: issue.docTo }, suggestion).run();
    const remaining = issues.filter((candidate) => candidate !== issue);
    setIssues(remaining);
    setActiveIndex(0);
  };

  const ignore = (issue: LocatedIssue) => {
    setIgnored((current) => [...current, issue.word]);
    const remaining = issues.filter((candidate) => candidate !== issue);
    setIssues(remaining);
    setActiveIndex(0);
  };

  const dismiss = () => { setPanelOpen(false); setIssues([]); setSpellNote(null); };

  const switchMode = (next: Mode) => {
    if (next === 'rich' && editor && mode === 'markdown') {
      editor.commands.setContent(sanitizeMarkdown(value), { contentType: 'markdown', emitUpdate: false });
    }
    setMode(next);
    dismiss();
  };

  const run = (command: (chain: NonNullable<typeof editor>) => void) => {
    if (!editor || mode !== 'rich') return;
    command(editor);
  };

  const current = issues[activeIndex];

  return (
    <div className="m-paper rounded-xl">
      <div className="flex flex-wrap items-center gap-1 border-b border-black/5 p-2">
        <Button className="bg-lavender text-ink px-2 py-1 text-xs" onClick={() => switchMode(mode === 'rich' ? 'markdown' : 'rich')}>
          {mode === 'rich' ? 'Markdown mode' : 'Rich text mode'}
        </Button>
        {mode === 'rich' && (
          <>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Bold" onClick={() => run((e) => { e.chain().focus().toggleBold().run(); })}>B</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs italic" aria-label="Italic" onClick={() => run((e) => { e.chain().focus().toggleItalic().run(); })}>I</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs underline" aria-label="Underline" onClick={() => run((e) => { e.chain().focus().toggleUnderline().run(); })}>U</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Check spelling in entry" data-testid="spell-check-button" onClick={checkSpelling}>ABC</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs line-through" aria-label="Strikethrough" onClick={() => run((e) => { e.chain().focus().toggleStrike().run(); })}>S</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Heading" onClick={() => run((e) => { e.chain().focus().toggleHeading({ level: 2 }).run(); })}>H2</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Bullet list" onClick={() => run((e) => { e.chain().focus().toggleBulletList().run(); })}>• List</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Numbered list" onClick={() => run((e) => { e.chain().focus().toggleOrderedList().run(); })}>1. List</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Checklist" onClick={() => run((e) => { e.chain().focus().toggleTaskList().run(); })}>☑</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Blockquote" onClick={() => run((e) => { e.chain().focus().toggleBlockquote().run(); })}>❝</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Inline code" onClick={() => run((e) => { e.chain().focus().toggleCode().run(); })}>&lt;/&gt;</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Code block" onClick={() => run((e) => { e.chain().focus().toggleCodeBlock().run(); })}>Code</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Horizontal divider" onClick={() => run((e) => { e.chain().focus().setHorizontalRule().run(); })}>—</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Insert table" onClick={() => run((e) => { e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); })}>Table</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Undo" onClick={() => run((e) => { e.chain().focus().undo().run(); })}>↶</Button>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" aria-label="Redo" onClick={() => run((e) => { e.chain().focus().redo().run(); })}>↷</Button>
          </>
        )}
      </div>
      {panelOpen && (
        <div className="mt-2 rounded-xl border border-black/5 bg-surface/40 p-3 text-sm" data-testid="spelling-panel">
          <div className="flex items-center justify-between gap-2">
            <strong>Spelling</strong>
            <Button className="bg-lavender text-ink px-2 py-1 text-xs" onClick={dismiss}>Dismiss</Button>
          </div>
          {spellNote && <p className="mt-1 text-xs text-muted">{spellNote}</p>}
          {current && (
            <div className="mt-2">
              <p className="text-xs text-muted">{issues.length} possible {issues.length === 1 ? 'word' : 'words'} — “{current.word}”</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {current.suggestions.map((suggestion) => (
                  <Button key={suggestion} className="bg-lavender text-ink px-2 py-1 text-xs" onClick={() => accept(suggestion, current)}>{suggestion}</Button>
                ))}
                <Button className="bg-lavender text-ink px-2 py-1 text-xs" onClick={() => ignore(current)}>Ignore</Button>
                <Button className="bg-lavender text-ink px-2 py-1 text-xs" onClick={() => setActiveIndex((index) => (index + 1) % issues.length)}>Next</Button>
              </div>
            </div>
          )}
          {!current && !spellNote && <p className="mt-1 text-xs text-muted">No spelling issues found.</p>}
          <p className="mt-2 text-xs text-muted">Nothing changes unless you choose a suggestion.</p>
        </div>
      )}
      {mode === 'rich' ? (
        <EditorContent editor={editor} className="p-4" />
      ) : (
        <textarea
          aria-label={label}
          className="h-56 w-full rounded-b-xl border-0 bg-surface p-4 font-mono text-sm outline-none"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
