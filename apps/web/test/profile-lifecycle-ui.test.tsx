/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for profile sources */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const setProfileName = vi.fn();
vi.mock('../src/lib/profile-cache.js', () => ({ setProfileName: (value: string) => setProfileName(value) }));

const { announceSecurityReset } = await import('../src/lib/lock-events.js');
const { PrivateProfileSettings } = await import('../src/components/PrivateProfileSettings.js');

describe('private profile UI lifecycle', () => {
  it('drops a profile read that resolves after a lock', async () => {
    setProfileName.mockClear();
    const source = {
      read: async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { preferredName: 'Late Name', interests: [], onboardingDone: true };
      },
      save: async () => {},
    };
    const { unmount } = render(<PrivateProfileSettings source={source as any} onRevisit={() => {}} />);
    announceSecurityReset();
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(setProfileName).not.toHaveBeenCalled();
  });

  it('drops a profile save that completes after a lock', async () => {
    setProfileName.mockClear();
    const source = {
      read: async () => ({ preferredName: 'Early Name', interests: [], onboardingDone: true }),
      save: async () => { await new Promise((resolve) => setTimeout(resolve, 30)); },
    };
    const { unmount } = render(<PrivateProfileSettings source={source as any} onRevisit={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('Preferred name')).toHaveValue('Early Name'));
    expect(setProfileName).toHaveBeenCalledWith('Early Name');
    setProfileName.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Save private profile' }));
    announceSecurityReset();
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(setProfileName).not.toHaveBeenCalled();
  });
});
