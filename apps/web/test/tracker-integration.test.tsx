import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryVaultStore } from '@memoirly/vault';
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { createWebProvider } from '../src/lib/crypto/web-provider.js';

setDefaultCryptoProvider(createWebProvider());
import { LocalDataSource, type LocalStore } from '../src/lib/data-source.js';
import { TrackerHub } from '../src/components/TrackerHub.js';
import { TRACKERS } from '../src/lib/trackers.js';

const PASS = 'a-strong-test-password-123';

async function unlockedSource(store: MemoryVaultStore): Promise<LocalDataSource> {
  const ds = new LocalDataSource(store as unknown as LocalStore);
  await ds.create(PASS);
  return ds;
}

function fillFields() {
  TRACKERS.forEach((t) => {
    t.fields.forEach((f) => {
      const el = screen.queryByLabelText(f.label) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el) return;
      if (f.type === 'checkbox') fireEvent.click(el);
      else fireEvent.change(el, { target: { value: f.type === 'date' ? '2026-06-01' : f.type === 'number' ? '5' : f.type === 'time' ? '22:00' : `test-${f.key}` } });
    });
  });
}

beforeEach(() => { cleanup(); });
afterEach(() => { cleanup(); });

describe('Phase 3 tracker local integration (11 modules)', () => {
  it('navigates to all 11 trackers and shows empty + stat states', async () => {
    const ds = await unlockedSource(new MemoryVaultStore());
    render(<TrackerHub source={ds} />);
    expect(screen.getByTestId('tracker-hub')).toBeInTheDocument();
    for (const t of TRACKERS) {
      fireEvent.click(screen.getByRole('button', { name: t.label }));
      await waitFor(() => expect(screen.getByText(new RegExp(`No ${t.label.toLowerCase()} entries`, 'i'))).toBeInTheDocument());
    }
  });

  for (const tracker of TRACKERS) {
    it(`${tracker.label}: create, reload, edit, delete`, async () => {
      const store = new MemoryVaultStore();
      const ds = await unlockedSource(store);
      const view = render(<TrackerHub source={ds} />);
      fireEvent.click(screen.getByRole('button', { name: tracker.label }));
      await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
      fillFields();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.getAllByTestId('tracker-row').length).toBe(1));
      expect(screen.getByText(new RegExp('saved', 'i'))).toBeInTheDocument();

      // reload (new DS on same encrypted store) -> record persists
      view.unmount();
      const ds2 = new LocalDataSource(store as unknown as LocalStore);
      await ds2.unlock(PASS);
      render(<TrackerHub source={ds2} />);
      fireEvent.click(screen.getByRole('button', { name: tracker.label }));
      await waitFor(() => expect(screen.getAllByTestId('tracker-row').length).toBe(1));

      // edit first field
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const first = tracker.fields[0]!;
      const input = screen.getByLabelText(first.label) as HTMLInputElement | HTMLTextAreaElement;
      const editedValue = first.type === 'date' ? '2026-06-02' : first.type === 'number' ? '6' : first.type === 'time' ? '23:00' : 'edited-value';
      fireEvent.change(input, { target: { value: editedValue } });
      fireEvent.click(screen.getByRole('button', { name: 'Update' }));
      await waitFor(() => expect(screen.getByText(/updated/i)).toBeInTheDocument());

      // delete with confirmation
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
      await waitFor(() => expect(screen.queryByTestId('tracker-row')).not.toBeInTheDocument());
    });
  }

  it('clears decrypted tracker rows when the vault locks', async () => {
    const ds = await unlockedSource(new MemoryVaultStore());
    render(<TrackerHub source={ds} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mood' }));
    fillFields();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getAllByTestId('tracker-row').length).toBe(1));
    ds.lock();
    fireEvent(window, new Event('pagehide'));
    await waitFor(() => expect(screen.queryByTestId('tracker-row')).not.toBeInTheDocument());
    expect(screen.getByText(/Vault locked/i)).toBeInTheDocument();
  });
});
