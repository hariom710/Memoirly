import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PasswordField } from '../src/components/ui.js';

describe('password field', () => {
  it('toggles visibility, warns about Caps Lock and shows local strength', () => {
    render(<PasswordField id="pw" label="Password" showStrength value="a-long-unique-passphrase-2026" onChange={() => {}} />);
    const input = screen.getByLabelText('Password') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Reveal entered text' }));
    expect(input.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide entered text' }));
    expect(input.type).toBe('password');

    fireEvent.keyDown(input, { modifierCapsLock: true });
    expect(screen.getByText(/Caps Lock is on/i)).toBeInTheDocument();

    expect(screen.getByText(/Password strength: strong/i)).toBeInTheDocument();
  });
});
