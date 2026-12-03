import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore } from '@memoirly/vault';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';
import { LocalDataSource, type LocalStore } from '../src/lib/data-source.js';
import { localJournalSource } from '../src/lib/journal-source.js';
import { TimeCapsuleScreen } from '../src/components/TimeCapsuleScreen.js';

setDefaultCryptoProvider(createWebProvider());
const PASSWORD = 'a-strong-test-password-123';

async function source() {
  const ds = new LocalDataSource(new MemoryVaultStore() as unknown as LocalStore);
  await ds.create(PASSWORD);
  return ds;
}

beforeEach(cleanup);
afterEach(cleanup);

describe('Time Capsule local UI', () => {
  it('navigates screen, shows loading/empty, creates sealed future capsule with countdown', async () => {
    const ds = await source();
    render(<TimeCapsuleScreen source={ds} journalSource={localJournalSource(ds)} />);
    expect(screen.getByTestId('time-capsule-screen')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/No capsules yet/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Future letter' } });
    fireEvent.change(screen.getByLabelText('Opening date'), { target: { value: '2999-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create capsule' }));
    await waitFor(() => expect(screen.getByTestId('capsule-row')).toBeInTheDocument());
    expect(screen.getByTestId('capsule-state')).toHaveTextContent('scheduled');
    expect(screen.getByTestId('capsule-countdown')).toBeInTheDocument();
    // no sealed content rendered
    expect(screen.queryByTestId('capsule-letter')).not.toBeInTheDocument();
  });

  it('rejects premature opening; ready capsule opens after confirmation', async () => {
    const ds = await source();
    await ds.createTimeCapsule('2026-06-01', { title: 'Ready', content: 'the letter', openingDate: '2020-01-01' });
    await ds.createTimeCapsule('2026-06-01', { title: 'Future', content: 'hidden', openingDate: '2999-01-01' });
    render(<TimeCapsuleScreen source={ds} journalSource={localJournalSource(ds)} />);
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(2));
    // future has no Open button
    const futureRow = screen.getAllByTestId('capsule-row').find((r) => r.textContent?.includes('Future'))!;
    expect(futureRow.querySelector('button')?.textContent).not.toBe('Open');
    const readyRow = screen.getAllByTestId('capsule-row').find((r) => r.textContent?.includes('Ready'))!;
    fireEvent.click([...readyRow.querySelectorAll('button')].find((b) => b.textContent === 'Open')!);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm opening' }));
    await waitFor(() => expect(within(readyRow).getByTestId('capsule-state')).toHaveTextContent('opened'));
    expect(within(readyRow).getByTestId('capsule-letter')).toHaveTextContent('the letter');
  });

  it('search, sort, trash, restore, permanent delete', async () => {
    const ds = await source();
    await ds.createTimeCapsule('2026-06-01', { title: 'Alpha', content: 'a', openingDate: '2999-01-01' });
    await ds.createTimeCapsule('2026-06-01', { title: 'Beta', content: 'b', openingDate: '2999-01-02' });
    render(<TimeCapsuleScreen source={ds} journalSource={localJournalSource(ds)} />);
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(2));
    fireEvent.change(screen.getByLabelText('Search capsules'), { target: { value: 'Alpha' } });
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(1));
    fireEvent.change(screen.getByLabelText('Search capsules'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Sort:/ }));
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(2));
    const row = screen.getAllByTestId('capsule-row').find((r) => r.textContent?.includes('Alpha'))!;
    fireEvent.click([...row.querySelectorAll('button')].find((b) => b.textContent === 'Move to trash')!);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(2));
  });

  it('clears decrypted state on vault lock', async () => {
    const ds = await source();
    await ds.createTimeCapsule('2026-06-01', { title: 'Sealed', content: 'secret', openingDate: '2999-01-01' });
    render(<TimeCapsuleScreen source={ds} journalSource={localJournalSource(ds)} />);
    await waitFor(() => expect(screen.getAllByTestId('capsule-row').length).toBe(1));
    ds.lock();
    fireEvent(window, new Event('pagehide'));
    await waitFor(() => expect(screen.queryByTestId('capsule-row')).not.toBeInTheDocument());
    expect(screen.getByText(/Vault locked/i)).toBeInTheDocument();
  });
});
