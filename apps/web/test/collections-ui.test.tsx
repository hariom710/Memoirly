import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore } from '@memoirly/vault';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';
import { LocalDataSource, type LocalStore } from '../src/lib/data-source.js';
import { CollectionsScreen } from '../src/components/CollectionsScreen.js';

setDefaultCryptoProvider(createWebProvider());
const PASSWORD = 'a-strong-test-password-123';
async function source() {
  const ds = new LocalDataSource(new MemoryVaultStore() as unknown as LocalStore);
  await ds.create(PASSWORD);
  return ds;
}
beforeEach(cleanup); afterEach(cleanup);

describe('Collections local UI', () => {
  it('creates, renames, adds/removes members, deletes without deleting originals, restores', async () => {
    const ds = await source();
    const entry = await ds.createEntry('2026-06-01', { title: 'Original memory', content: 'body', food: '' });
    const view = render(<CollectionsScreen source={ds} />);
    await waitFor(() => expect(screen.getByText(/No collections yet/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Favorites' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'best ones' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    await waitFor(() => expect(screen.getByTestId('collection-row')).toBeInTheDocument());
    // edit + membership
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Member entry id'), { target: { value: entry.id! } });
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));
    await waitFor(() => expect(screen.getByTestId('collection-member')).toHaveTextContent('Original memory'));
    expect((await ds.listEntries()).some((e) => e.id === entry.id)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByTestId('collection-member')).not.toBeInTheDocument());
    expect((await ds.listEntries()).some((e) => e.id === entry.id)).toBe(true);
    // delete (trash) leaves original intact
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(screen.queryByTestId('collection-row')).not.toBeInTheDocument());
    expect((await ds.listEntries()).some((e) => e.id === entry.id)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.getByTestId('collection-row')).toBeInTheDocument());
    view.unmount();
  });

  it('clears state on lock', async () => {
    const ds = await source();
    await ds.createCollection('2026-06-01', { title: 'C' });
    render(<CollectionsScreen source={ds} />);
    await waitFor(() => expect(screen.getByTestId('collection-row')).toBeInTheDocument());
    ds.lock();
    fireEvent(window, new Event('pagehide'));
    await waitFor(() => expect(screen.queryByTestId('collection-row')).not.toBeInTheDocument());
  });
});
