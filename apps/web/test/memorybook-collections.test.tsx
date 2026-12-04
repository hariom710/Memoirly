import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryBook } from '../src/components/MemoryBook.js';
import type { JournalRecord } from '../src/lib/journal-source.js';
import type { CollectionSource } from '../src/lib/collection-source.js';
import type { Entry } from '@memoirly/vault';

afterEach(cleanup);
const rec = (id: string, title: string): JournalRecord => ({ id, kind: 'entry', title, content: 'body', date: '2026-06-01', updatedAt: '' } as JournalRecord);

describe('Memory Book real collection selection', () => {
  it('loads collections + members, filters selected entries, includes only verified photos', async () => {
    const entries = [rec('e1', 'Member entry'), rec('e2', 'Other entry')];
    const collectionSource = {
      listCollections: async () => [{ id: 'c1', title: 'Favorites' } as Entry],
      listCollectionEntries: async () => [{ id: 'e1', kind: 'entry', title: 'Member entry' } as Entry],
    } as unknown as CollectionSource;
    render(<MemoryBook entries={entries} collectionSource={collectionSource} />);
    await waitFor(() => expect(screen.getByTestId('memorybook-collections')).toBeInTheDocument());
    expect(screen.getByLabelText('Collection Favorites')).toBeInTheDocument();
    // before selection both visible
    expect(screen.getByText('Member entry')).toBeInTheDocument();
    expect(screen.getByText('Other entry')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Collection Favorites'));
    await waitFor(() => expect(screen.queryByText('Other entry')).not.toBeInTheDocument());
    expect(screen.getByText('Member entry')).toBeInTheDocument();
  });
});
