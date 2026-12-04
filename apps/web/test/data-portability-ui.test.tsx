import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DataPortabilityScreen } from '../src/components/DataPortabilityScreen.js';
import type { ImportTarget } from '../src/lib/portability.js';

afterEach(cleanup);
const source: ImportTarget = {
  listEntries: async () => [],
  createEntry: async () => ({}),
};

describe('Phase 7 data portability UI', () => {
  it('shows privacy warning, previews, imports and reports summary', async () => {
    render(<DataPortabilityScreen source={source} />);
    expect(screen.getByTestId('data-portability')).toBeInTheDocument();
    expect(screen.getByText(/NOT encrypted/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Import text'), { target: { value: '---\ndate: 2026-01-01\ntitle: Imported\n---\nHello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(screen.getByTestId('import-preview')).toHaveTextContent('1 records'));
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    await waitFor(() => expect(screen.getByTestId('import-summary')).toHaveTextContent('Imported 1'));
  });

  it('reports malformed input instead of crashing', async () => {
    render(<DataPortabilityScreen source={source} />);
    fireEvent.change(screen.getByLabelText('Import format'), { target: { value: 'json' } });
    fireEvent.change(screen.getByLabelText('Import text'), { target: { value: '{bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  });
});
