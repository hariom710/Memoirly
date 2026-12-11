/* eslint-disable @typescript-eslint/no-explicit-any -- test store double */
import { setDefaultCryptoProvider } from '@memoirly/crypto';
import { MemoryVaultStore } from '@memoirly/vault';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@memoirly/crypto/fixtures', () => ({
  argon2Kat: { password: 'x', salt: '00', kdf: {}, expected: '00' },
  vector: { dek: '00', iv: '00', plaintext: '00', ciphertext: '00' },
  fromHex: (value: string) => new Uint8Array(value.length / 2),
  toHex: () => '00',
}));
import { createWebProvider } from '../src/lib/crypto/web-provider.js';
import { LocalApp } from '../src/local/LocalApp.js';

beforeAll(() => setDefaultCryptoProvider(createWebProvider()));
beforeEach(() => localStorage.clear());

describe('LocalApp vault deletion', () => {
  it('locks and stays unlocked on screen when wipe fails', async () => {
    const store = new MemoryVaultStore() as any;
    store.wipe = async () => { throw new Error('disk offline'); };
    render(<LocalApp store={store} />);

    const passwordField = await screen.findByLabelText('Password (12+ characters)');
    fireEvent.change(passwordField, { target: { value: 'delete-test-password-123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'delete-test-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create vault' }));
    await screen.findByText('Save your recovery key');
    const key = screen.getByTestId('recovery-key').textContent!.trim();
    fireEvent.change(screen.getByLabelText('Type the key again to continue'), { target: { value: key } });
    fireEvent.click(screen.getByRole('button', { name: 'I saved it — continue' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Settings', exact: true })).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: 'Settings', exact: true }));
    fireEvent.change(screen.getByLabelText('Delete vault (type DELETE and enter password)'), { target: { value: 'DELETE' } });
    fireEvent.change(screen.getByLabelText('Delete password'), { target: { value: 'delete-test-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete vault' }));

    await waitFor(() => expect(screen.getByText(/some records may already have been removed/i)).toBeVisible());
    expect(screen.getByText('Unlock your diary')).toBeVisible();
    expect(store.rawSnapshot().header).toBeTruthy();
  });
});
