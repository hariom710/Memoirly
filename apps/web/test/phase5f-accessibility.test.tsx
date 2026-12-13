import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { EntryActionsMenu } from '../src/components/EntryActionsMenu.js';
import { JournalBrowser } from '../src/components/JournalBrowser.js';
import type { JournalRecord, JournalSource } from '../src/lib/journal-source.js';

const entry: JournalRecord = {
  id: 'e1', kind: 'entry', date: '2026-06-12', title: 'A quiet Sunday', content: 'A calm morning.',
  tags: ['gratitude'], mood: 'peace', favourite: true, pinned: false,
  updatedAt: '2026-06-12T10:00:00Z', createdAt: '2026-06-12T09:00:00Z',
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('Phase 5F: contextual action menu', () => {
  const actions = [
    { label: 'Duplicate entry', onSelect: vi.fn() },
    { label: 'Add favourite', onSelect: vi.fn() },
    { label: 'Move to trash', destructive: true, onSelect: vi.fn() },
  ];

  it('exposes menu semantics, focus on open and focus restoration on Escape', () => {
    render(<EntryActionsMenu label="Actions for A quiet Sunday" actions={actions} />);
    const trigger = screen.getByRole('button', { name: 'Actions for A quiet Sunday' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Actions for A quiet Sunday' });
    expect(menu).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(trigger);
  });

  it('supports arrow-key navigation and outside-click dismissal', () => {
    render(<EntryActionsMenu label="Entry actions" actions={actions} />);
    const trigger = screen.getByRole('button', { name: 'Entry actions' });
    fireEvent.click(trigger);
    const items = screen.getAllByRole('menuitem');
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(document, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('runs the selected action and returns focus to the trigger', () => {
    const onSelect = vi.fn();
    render(<EntryActionsMenu label="Entry actions" actions={[{ label: 'Duplicate entry', onSelect }]} />);
    const trigger = screen.getByRole('button', { name: 'Entry actions' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate entry' }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Phase 5F: quiet entry cards', () => {
  function renderBrowser() {
    const handlers = {
      onOpen: vi.fn(), onTrash: vi.fn(), onFavourite: vi.fn(), onPin: vi.fn(), onDuplicate: vi.fn(),
    };
    render(
      <JournalBrowser
        source={{ wordCount: () => 2 } as unknown as JournalSource}
        entries={[entry]}
        filters={{}}
        onFiltersChange={vi.fn()}
        onSearch={vi.fn()}
        onClearFilters={vi.fn()}
        handlers={handlers}
      />,
    );
    return handlers;
  }

  it('keeps one primary edit action plus one accessible menu per card', async () => {
    const handlers = renderBrowser();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Duplicate entry' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Actions for/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate entry' }));
    expect(handlers.onDuplicate).toHaveBeenCalledWith(entry);
  });

  it('announces result counts politely and labels every view toggle', () => {
    renderBrowser();
    expect(screen.getByTestId('result-count').querySelector('[aria-live="polite"]')).toHaveTextContent('1 entry');
    for (const name of ['List', 'Grid', 'Calendar', 'Timeline']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed');
    }
  });

  it('renders tags as labelled chips with balanced text containers', async () => {
    renderBrowser();
    await waitFor(() => expect(screen.getByTestId('entry-tags')).toHaveTextContent('gratitude'));
    expect(screen.getByTestId('browse-entry-card').className).toContain('m-entry-card');
  });
});
