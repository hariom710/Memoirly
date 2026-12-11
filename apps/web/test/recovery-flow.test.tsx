import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Recovery from '../src/pages/Recovery.js';

const envelope = { kdf: { m: 1, t: 1, p: 1, hashLength: 32, salt: 'c2FsdA' }, wrappedDek: 'd2xk', wrappedDekRecovery: 'cmVj' };
const put = vi.fn(async () => {});
const rotate = vi.fn(async () => { throw new Error('interrupted'); });

vi.mock('@serenity-kit/opaque', () => ({
  ready: Promise.resolve(),
  client: {
    startLogin: () => ({ clientLoginState: {}, startLoginRequest: 'req' }),
    finishLogin: () => ({ finishLoginRequest: 'finish' }),
  },
}));
vi.mock('../src/lib/api.js', () => ({
  api: async () => ({ username: 'alice', envelope }),
  post: async () => ({ loginId: 'login', loginResponse: 'resp' }),
  put: (...args: unknown[]) => put(...args),
}));
vi.mock('../src/lib/crypto-client.js', () => ({
  unlockWithRecovery: async () => ({ content: {}, food: {}, metadata: {} }),
  rewrapFromRecovery: async () => ({
    envelope: { ...envelope, wrappedDek: 'bmV3LXdyYXAs' },
    keys: { content: {}, food: {}, metadata: {} },
  }),
}));
vi.mock('../src/lib/auth-record.js', () => ({ rotateAuthRecord: (...args: unknown[]) => rotate(...args) }));

describe('recovery password reset', () => {
  it('rewraps the DEK before rotation and leaves recovery guidance when rotation is interrupted', async () => {
    render(<MemoryRouter><Recovery /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Recovery key'), { target: { value: 'a-valid-recovery-key-123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify recovery key' }));
    await screen.findByTestId('recovery-password-form');

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'a-brand-new-password-123' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'a-brand-new-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));

    await waitFor(() => expect(put).toHaveBeenCalledWith('/account/password', expect.objectContaining({
      wrappedDek: 'bmV3LXdyYXAs',
      envelope: expect.objectContaining({ wrappedDekRecovery: envelope.wrappedDekRecovery }),
    })));
    expect(rotate).toHaveBeenCalledWith('a-brand-new-password-123', 'password');
    expect(screen.getByText(/recovery key still works/i)).toBeInTheDocument();
  });
});
