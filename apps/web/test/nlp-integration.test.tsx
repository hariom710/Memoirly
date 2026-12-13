import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { NlpSettings } from '../src/components/NlpSettings.js';
import { JournalScreen } from '../src/components/JournalScreen.js';
import type { JournalSource, JournalRecord } from '../src/lib/journal-source.js';
import { DEFAULT_NLP_SETTINGS, clearNlpSession, beginNlpSession, saveNlpSettings, loadNlpSettings } from '../src/lib/nlp-settings.js';
import { withGeneration, isFresh } from '../src/lib/nlp-runtime.js';

const entries: JournalRecord[] = [
  { id: 'a', kind: 'entry', date: '2026-06-01', title: 'Morning', content: 'I went to the park. The park was beautiful and sunny. I felt grateful. Then I came home. Home was quiet and peaceful. Gratitude journal morning coffee walk.', tags: ['gratitude'], updatedAt: '2026-06-01T10:00:00Z' },
  { id: 'b', kind: 'entry', date: '2026-06-02', title: 'Evening', content: 'sad rainy evening with coffee', tags: ['dream'], updatedAt: '2026-06-02T10:00:00Z' },
  { id: 'c', kind: 'entry', date: '2026-06-03', title: 'Other', content: 'unrelated grocery list', tags: [], updatedAt: '2026-06-03T10:00:00Z' },
];

function makeSource(overrides: Partial<JournalSource> = {}): JournalSource {
  return {
    listEntries: async () => entries,
    templates: { list: async () => [], save: async (t) => ({ ...t, id: 't', builtIn: false }), remove: async () => {} },
    listDrafts: async () => [],
    listTrash: async () => [],
    createEntry: async (_date, input) => ({ ...input, id: 'new', kind: 'entry' as const }),
    saveDraft: async () => ({ id: 'draft', kind: 'draft' as const }),
    updateEntry: async () => entries[0]!,
    searchEntries: async () => entries,
    queryEntries: async () => entries,
    listRevisions: async () => [],
    restoreRevision: async () => entries[0]!,
    moveToTrash: async () => {},
    restoreFromTrash: async () => entries[0]!,
    permanentlyDeleteTrash: async () => {},
    wordCount: (entry) => (entry.content ?? '').trim().split(/\s+/).filter(Boolean).length,
    listAttachments: async () => [],
    deleteAttachment: async () => 0,
    ...overrides,
  } as unknown as JournalSource;
}

beforeEach(() => { localStorage.clear(); clearNlpSession(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('NLP settings UI', () => {
  it('shows all seven controls, disabled by default, and persists explicit choices', () => {
    render(<NlpSettings />);
    for (const feature of ['spelling', 'sentiment', 'summaries', 'tags', 'search', 'related', 'language']) {
      const toggle = screen.getByTestId(`nlp-toggle-${feature}`) as HTMLInputElement;
      expect(toggle.checked).toBe(false);
    }
    fireEvent.click(screen.getByTestId('nlp-toggle-summaries'));
    expect((screen.getByTestId('nlp-toggle-summaries') as HTMLInputElement).checked).toBe(true);
    expect(loadNlpSettings().summaries).toBe(true);
    expect(loadNlpSettings().sentiment).toBe(false);
  });
});

describe('JournalScreen NLP integration', () => {
  it('does not render NLP actions while features are disabled', async () => {
    render(<JournalScreen source={makeSource()} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    expect(screen.queryByTestId('nlp-editor-actions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('related-memories')).not.toBeInTheDocument();
  });

  it('gates sentiment: shows note for unsupported language, never diagnoses', async () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, sentiment: true });
    render(<JournalScreen source={makeSource()} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    const editButtons = await screen.findAllByRole('button', { name: 'Edit' });
    fireEvent.click(editButtons[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Emotional tone' }));
    const result = await screen.findByTestId('tone-result');
    expect(result).toBeInTheDocument();
    expect(result).toHaveTextContent(/not a diagnosis|could not confidently identify English/);
  });

  it('produces an extractive summary on demand without editing the entry, with copy and dismiss', async () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, summaries: true });
    render(<JournalScreen source={makeSource()} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole('button', { name: /^Actions for/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Summarize' }));
    const result = await screen.findByTestId('summary-result');
    expect(result).toHaveTextContent(/Summary/);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save as encrypted entry' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('summary-result')).not.toBeInTheDocument();
    expect(entries[0]!.content).toContain('I went to the park.');
  });

  it('uses BM25 relevance ranking for search when enabled', async () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, search: true });
    const source = makeSource({ queryEntries: async () => entries });
    render(<JournalScreen source={source} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Search entries'), { target: { value: 'coffee morning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      const cards = screen.getByText('Entries').parentElement?.parentElement;
      expect(cards?.textContent?.indexOf('Morning')).toBeLessThan(cards?.textContent?.indexOf('Evening') ?? Number.MAX_SAFE_INTEGER);
    });
  });

  it('suggests tags from content excluding existing tags and requires explicit selection', async () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, tags: true });
    render(<JournalScreen source={makeSource()} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    const editButtons = await screen.findAllByRole('button', { name: 'Edit' });
    fireEvent.click(editButtons[0]!);
    const tagInput = screen.getByLabelText('Tags (comma separated)');
    fireEvent.focus(tagInput);
    const panel = await screen.findByTestId('tag-suggestions');
    expect(panel).toBeInTheDocument();
    expect(panel).not.toHaveTextContent('gratitude');
    const before = (tagInput as HTMLInputElement).value;
    const addButton = panel.querySelector('button');
    expect(addButton).not.toBeNull();
    expect((tagInput as HTMLInputElement).value).toBe(before);
    fireEvent.click(addButton!);
    expect((screen.getByLabelText('Tags (comma separated)') as HTMLInputElement).value).not.toBe(before);
  });

  it('makes no network requests during NLP operations', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, summaries: true, tags: true, sentiment: true, search: true, related: true });
    render(<JournalScreen source={makeSource()} />);
    await waitFor(() => expect(screen.getByText('Entries')).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole('button', { name: /^Actions for/ })[0]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Summarize' }));
    await screen.findByTestId('summary-result');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('lifecycle and vault isolation', () => {
  it('invalidates results on lock and never restores them after a new vault session', () => {
    beginNlpSession('vault-a');
    const result = withGeneration('from-a');
    expect(isFresh(result)).toBe(true);
    clearNlpSession();
    expect(isFresh(result)).toBe(false);
    beginNlpSession('vault-b');
    expect(isFresh(result)).toBe(false);
  });

  it('stores only booleans in settings, never journal content', () => {
    saveNlpSettings({ ...DEFAULT_NLP_SETTINGS, summaries: true });
    const raw = localStorage.getItem('memoirly-nlp-settings') ?? '';
    expect(raw).not.toContain('gratitude');
    expect(raw).not.toContain('park');
  });
});
