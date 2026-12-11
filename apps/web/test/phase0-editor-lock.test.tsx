/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for the editor mock */
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import { RichTextEditor } from '../src/components/RichTextEditor.js';

vi.mock('@tiptap/react', async () => {
  const React = await import('react');
  const instances: any[] = [];

  class FakeEditor {
    destroyed = false;
    history: string[] = [];
    constructor(public content: string, private readonly onChange: (arg: { editor: FakeEditor }) => void) {
      instances.push(this);
    }
    getMarkdown() { return this.content; }
    apply(next: string) {
      this.history.push(this.content);
      this.content = next;
      this.onChange({ editor: this });
    }
    commands = {
      setContent: (next: string) => this.apply(next),
      undo: () => { if (this.history.length) this.apply(this.history.pop()!); },
      redo: () => { /* no redo state in the fake; new instances have no history */ },
    };
  }

  const useEditor = (options: any, deps: any[]) => {
    const ref = React.useRef<any>(null);
    const key = deps?.[0];
    if (!ref.current || ref.current.key !== key) {
      if (ref.current) ref.current.editor.destroyed = true;
      ref.current = { key, editor: new FakeEditor(options.content, options.onUpdate) };
    }
    return ref.current.editor;
  };
  const EditorContent = ({ editor }: any) => React.createElement('div', {
    'data-testid': 'tiptap-content', 'data-content': editor.getMarkdown(),
  });
  return { useEditor, EditorContent, instances };
});

describe('editor history and lock', () => {
  it('cannot undo back to sensitive content after lock, unlock or vault switch', async () => {
    const tiptap = (await import('@tiptap/react')) as any;
    const instances = tiptap.instances as any[];
    const rendered = render(<RichTextEditor value="old vault secret" onChange={() => {}} />);

    act(() => instances[0].commands.setContent('old vault secret edited'));
    expect(instances[0].history).toContain('old vault secret');

    // Lock clears the parent's value and bumps the reset epoch.
    announceSecurityReset();
    rendered.rerender(<RichTextEditor value="" onChange={() => {}} />);
    expect(instances).toHaveLength(2);
    expect(instances[0].destroyed).toBe(true);
    expect(instances[1].getMarkdown()).toBe('');

    act(() => instances[0].commands.undo()); // stale instance must not affect the live editor
    act(() => instances[1].commands.undo()); // fresh instance has no history
    expect(instances[1].getMarkdown()).toBe('');
    expect(rendered.getByTestId('tiptap-content').getAttribute('data-content')).toBe('');

    // Unlock into a different vault: another epoch, another empty-history editor.
    announceSecurityReset();
    rendered.rerender(<RichTextEditor value="new vault content" onChange={() => {}} />);
    expect(instances).toHaveLength(3);
    expect(instances[2].history).toEqual([]);
    act(() => instances[2].commands.undo());
    expect(instances[2].getMarkdown()).toBe('new vault content');
  });
});
