import { Editor } from '@tiptap/core';
import { Markdown } from '@tiptap/markdown';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it } from 'vitest';
import { sanitizeMarkdown } from '../src/lib/markdown.js';

const extensions = [
  StarterKit.configure({ link: false }),
  Table,
  TableRow,
  TableHeader,
  TableCell,
  TaskList,
  TaskItem.configure({ nested: true }),
  Markdown,
];

describe('markdown safety', () => {
  it('removes raw HTML and executable link targets', () => {
    const input = '# Safe\n\n<script>window.bad = 1</script>\n\n[click](javascript:alert(1)) and ![img](data:text/html,x)';
    const clean = sanitizeMarkdown(input);
    expect(clean).toContain('# Safe');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('data:text/html');
  });

  it('keeps ordinary Markdown headings and emphasis', () => {
    expect(sanitizeMarkdown('# Title\n\n**bold** and *italic*')).toBe('# Title\n\n**bold** and *italic*');
  });
});

describe('canonical markdown round trip', () => {
  it('preserves headings, emphasis, lists, quotes, code and tables', () => {
    const source = [
      '# Title',
      '',
      '**bold** *italic* ~~strike~~ `inline`',
      '',
      '- one',
      '- two',
      '',
      '> quoted line',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '| A | B |',
      '| - | - |',
      '| 1 | 2 |',
    ].join('\n');
    const editor = new Editor({ extensions, content: sanitizeMarkdown(source), contentType: 'markdown' });
    const out = editor.getMarkdown();
    expect(out).toContain('# Title');
    expect(out).toContain('**bold**');
    expect(out).toContain('*italic*');
    expect(out).toContain('~~strike~~');
    expect(out).toContain('`inline`');
    expect(out).toContain('one');
    expect(out).toContain('quoted line');
    expect(out).toContain('const x = 1;');
    expect(out.replace(/\s+/g, ' ')).toContain('| A | B |');
    editor.destroy();
  });
});
