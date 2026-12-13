import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { JournalBrowser } from '../src/components/JournalBrowser.js';
import { loadBrowsePrefs } from '../src/lib/browse-prefs.js';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import { filterAndSortJournal, type JournalFilters, type JournalRecord, type JournalSource } from '../src/lib/journal-source.js';
import type { AttachmentItem } from '../src/components/AttachmentPreview.js';

function entry(id: string, date: string, overrides: Partial<JournalRecord> = {}): JournalRecord {
  return {
    id, kind: 'entry', date, title: `Entry ${id}`, content: `Preview for ${id}`,
    tags: ['gratitude'], category: 'life', mood: 'peace', updatedAt: `${date}T10:00:00Z`,
    createdAt: `${date}T09:00:00Z`, ...overrides,
  };
}

const ENTRIES = [
  entry('a', '2026-06-01', { title: 'Zebra', favourite: true, mood: 'love' }),
  entry('b', '2026-05-15', { pinned: true, mood: 'sadness' }),
  entry('c', '2025-12-24', { title: 'Alpha' }),
];

const ATTACHMENTS: Record<string, AttachmentItem[]> = {
  a: [{ id: 'att-1', value: {
    date: '2026-06-01', name: 'photo.png', sizeBytes: 1024, mimeType: 'image/png',
    thumbnailBase64: 'data:image/png;base64,AAAA', createdAt: '2026-06-01T10:00:00Z',
  } }],
};

type Props = React.ComponentProps<typeof JournalBrowser>;

function renderBrowser(overrides: Partial<Props> = {}) {
  const props: Props = {
    source: { wordCount: () => 1 } as unknown as JournalSource,
    entries: ENTRIES,
    attachments: ATTACHMENTS,
    filters: {},
    onFiltersChange: vi.fn(),
    onSearch: vi.fn(),
    onClearFilters: vi.fn(),
    handlers: {
      onOpen: vi.fn(), onTrash: vi.fn(), onFavourite: vi.fn(), onPin: vi.fn(), onDuplicate: vi.fn(),
    },
    ...overrides,
  };
  render(<JournalBrowser {...props} />);
  return props;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => cleanup());

describe('Phase 5E: view switching', () => {
  it('exposes four accessible views and remembers the non-sensitive preference', async () => {
    const props = renderBrowser();
    const switcher = screen.getByTestId('view-switcher');
    expect(switcher).toBeInTheDocument();
    for (const label of ['List', 'Grid', 'Calendar', 'Timeline']) {
      expect(switcher.querySelector(`button[aria-pressed]`) ).toBeTruthy();
      expect(switcher).toHaveTextContent(label);
    }
    expect(screen.getByTestId('browse-list')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Grid' }));
    await waitFor(() => expect(screen.getByTestId('browse-grid')).toBeInTheDocument());
    expect(loadBrowsePrefs().view).toBe('grid');
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');
    expect(props.onFiltersChange).not.toHaveBeenCalledWith(expect.objectContaining({ view: 'grid' }));
  });

  it('renders timeline groups by year and month', async () => {
    renderBrowser();
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }));
    await waitFor(() => expect(screen.getByTestId('browse-timeline')).toBeInTheDocument());
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByText('2025')).toBeInTheDocument();
    expect(screen.getAllByTestId('timeline-entry')).toHaveLength(3);
  });

  it('shows image thumbnails in grid memory cards', async () => {
    renderBrowser();
    fireEvent.click(screen.getByRole('button', { name: 'Grid' }));
    await waitFor(() => expect(screen.getByTestId('browse-grid')).toBeInTheDocument());
    expect(screen.getByAltText('')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
  });

  it('offers calendar view with direct date selection', async () => {
    const props = renderBrowser();
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
    await waitFor(() => expect(screen.getByTestId('browse-calendar')).toBeInTheDocument());
    expect(screen.getByTestId('browse-calendar-list')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Edit' }).length).toBeGreaterThan(0);
    expect(props.handlers.onOpen).not.toHaveBeenCalled();
  });
});

describe('Phase 5E: sorting, filtering and counts', () => {
  it('maps sort labels onto the existing source sort contract', () => {
    const props = renderBrowser();
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'createdOldest' } });
    expect(props.onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'created', sortDir: 'asc' }));
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'title' } });
    expect(props.onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'title', sortDir: 'asc' }));
  });

  it('shows a result count and an empty state with clear action', async () => {
    renderBrowser();
    expect(screen.getByTestId('result-count')).toHaveTextContent('3 entries');
    cleanup();
    const empty = renderBrowser({ entries: [] });
    await waitFor(() => expect(screen.getByTestId('browse-empty')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('browse-empty').querySelector('button')!);
    expect(empty.onClearFilters).toHaveBeenCalled();
  });

  it('filters to entries with attachments without decrypting to disk', async () => {
    renderBrowser({ hasAttachments: true, onHasAttachmentsChange: vi.fn() });
    expect(screen.getByTestId('result-count')).toHaveTextContent('1 entry');
    expect(screen.getByText('Zebra')).toBeInTheDocument();
    expect(screen.queryByText('Entry b')).not.toBeInTheDocument();
  });

  it('delegates search and clear to the parent, never reimplementing filtering', () => {
    const props = renderBrowser();
    fireEvent.change(screen.getByLabelText('Search entries'), { target: { value: 'coffee' } });
    expect(props.onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ query: 'coffee' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(props.onSearch).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
    expect(props.onClearFilters).toHaveBeenCalled();
  });
});

describe('Phase 5E: navigation, pagination and security', () => {
  it('opens an entry through the parent callback', () => {
    const props = renderBrowser();
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    expect(props.handlers.onOpen).toHaveBeenCalledWith(ENTRIES[0]);
  });

  it('loads additional entries incrementally and resets on security reset', async () => {
    const many = Array.from({ length: 30 }, (_, index) => entry(`e${index}`, '2026-06-01'));
    renderBrowser({ entries: many });
    await waitFor(() => expect(screen.getAllByTestId('browse-entry-card')).toHaveLength(24));
    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() => expect(screen.getAllByTestId('browse-entry-card')).toHaveLength(30));
    announceSecurityReset();
    await waitFor(() => expect(screen.getAllByTestId('browse-entry-card')).toHaveLength(24));
  });

  it('excludes private profiles, capsules and collections via the shared filter contract', () => {
    const records = [
      entry('ok', '2026-06-01'),
      entry('profile', '2026-06-01', { tags: ['memoirly-private-profile'] }),
      entry('capsule', '2026-06-01', { kind: 'timecapsule' }),
      entry('collection', '2026-06-01', { kind: 'collection' }),
    ];
    const filters: JournalFilters = {};
    const result = filterAndSortJournal(records as never, filters, () => 1);
    expect(result.map((item) => item.id)).toEqual(['ok']);
  });
});
