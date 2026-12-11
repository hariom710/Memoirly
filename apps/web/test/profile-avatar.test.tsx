import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PrivateProfileSettings } from '../src/components/PrivateProfileSettings.js';

describe('private profile avatar', () => {
  it('replaces and removes a locally selected avatar', async () => {
    const save = vi.fn(async () => {});
    const source = {
      read: async () => ({ preferredName: 'Asha', avatar: 'data:image/png;base64,AAAA', interests: [], onboardingDone: true }),
      save,
    };
    render(<PrivateProfileSettings source={source} onRevisit={() => {}} />);
    expect(await screen.findByAltText('Private avatar')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));
    expect(screen.queryByAltText('Private avatar')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save private profile' }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ avatar: undefined })));
  });
});
