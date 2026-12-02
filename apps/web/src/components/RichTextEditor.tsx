import { Markdown } from '@tiptap/markdown';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useState } from 'react';
import { sanitizeMarkdown } from '../lib/markdown.js';
import { Button } from './ui.js';

interface Props {
  value: string;
  onChange: (markdown: string) => void;
  label?: string;
}

type Mode = 'rich' | 'markdown';

/** Markdown is the canonical, versioned format; rich mode is an editing view over it. */
export function RichTextEditor({ value, onChange, label = 'Journal content' }: Props) {
  const [mode, setMode] = useState<Mode>('rich');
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
    onUpdate: ({ editor: current }) => onChange(current.getMarkdown()),
  });

  useEffect(() => {
    if (!editor || mode !== 'rich') return;
    if (editor.getMarkdown() !== value) {
      editor.commands.setContent(sanitizeMarkdown(value), { contentType: 'markdown', emitUpdate: false });
    }
  }, [editor, value, mode]);

  const switchMode = (next: Mode) => {
    if (next === 'rich' && editor && mode === 'markdown') {
      editor.commands.setContent(sanitizeMarkdown(value), { contentType: 'markdown', emitUpdate: false });
    }
    setMode(next);
  };

  const run = (command: (chain: NonNullable<typeof editor>) => void) => {
    if (!editor || mode !== 'rich') return;
    command(editor);
  };

  return (
    <div className="rounded-xl border border-black/5 bg-surface">
      <div className="flex flex-wrap items-center gap-1 border-b border-black/5 p-2">
        <Button className="px-2 py-1 text-xs" onClick={() => switchMode(mode === 'rich' ? 'markdown' : 'rich')}>
          {mode === 'rich' ? 'Markdown mode' : 'Rich text mode'}
        </Button>
        {mode === 'rich' && (
          <>
            <Button className="px-2 py-1 text-xs" aria-label="Bold" onClick={() => run((e) => { e.chain().focus().toggleBold().run(); })}>B</Button>
            <Button className="px-2 py-1 text-xs italic" aria-label="Italic" onClick={() => run((e) => { e.chain().focus().toggleItalic().run(); })}>I</Button>
            <Button className="px-2 py-1 text-xs underline" aria-label="Underline" onClick={() => run((e) => { e.chain().focus().toggleUnderline().run(); })}>U</Button>
            <Button className="px-2 py-1 text-xs line-through" aria-label="Strikethrough" onClick={() => run((e) => { e.chain().focus().toggleStrike().run(); })}>S</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Heading" onClick={() => run((e) => { e.chain().focus().toggleHeading({ level: 2 }).run(); })}>H2</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Bullet list" onClick={() => run((e) => { e.chain().focus().toggleBulletList().run(); })}>• List</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Numbered list" onClick={() => run((e) => { e.chain().focus().toggleOrderedList().run(); })}>1. List</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Checklist" onClick={() => run((e) => { e.chain().focus().toggleTaskList().run(); })}>☑</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Blockquote" onClick={() => run((e) => { e.chain().focus().toggleBlockquote().run(); })}>❝</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Inline code" onClick={() => run((e) => { e.chain().focus().toggleCode().run(); })}>&lt;/&gt;</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Code block" onClick={() => run((e) => { e.chain().focus().toggleCodeBlock().run(); })}>Code</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Horizontal divider" onClick={() => run((e) => { e.chain().focus().setHorizontalRule().run(); })}>—</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Insert table" onClick={() => run((e) => { e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); })}>Table</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Undo" onClick={() => run((e) => { e.chain().focus().undo().run(); })}>↶</Button>
            <Button className="px-2 py-1 text-xs" aria-label="Redo" onClick={() => run((e) => { e.chain().focus().redo().run(); })}>↷</Button>
          </>
        )}
      </div>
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
