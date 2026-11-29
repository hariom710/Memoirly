import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../src/components/ui.js';

describe('Button', () => {
  it('renders its label and is enabled', () => {
    render(<Button>Save entry</Button>);
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeEnabled();
  });
});
