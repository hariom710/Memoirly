import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { DashboardScreen } from '../src/components/DashboardScreen.js';
import type { DashboardSource } from '../src/lib/dashboard-analytics.js';

const source: DashboardSource = {
  listEntries: async () => [{ id: 'e1', kind: 'entry', date: '2026-12-01', title: 'Entry', content: 'hello world', updatedAt: '' }],
  listTrackerValues: async (kind: string) => kind === 'habit' ? [{ id: 'h', value: { date: '2026-12-01', completed: true } }] : [],
  listTimeCapsules: async () => [{ id: 'c', kind: 'timecapsule', openingDate: '2999-01-01' }],
  listCollections: async () => [],
  listAttachments: async () => [],
};

beforeEach(() => { localStorage.removeItem('memoirly-dashboard-prefs'); });
afterEach(cleanup);
const renderDash = () => render(<MemoryRouter><DashboardScreen source={source} /></MemoryRouter>);

describe('Phase 5 Dashboard UI', () => {
  it('loads real data, shows overview + quick actions + privacy notice', async () => {
    renderDash();
    await waitFor(() => expect(screen.getByTestId('dashboard-screen')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('widget-entries')).toHaveTextContent('1'));
    expect(screen.getByTestId('widget-words')).toHaveTextContent('2');
    expect(screen.getByText(/All analytics are computed on this device/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write in Journal' })).toBeInTheDocument();
    expect(screen.getByTestId('heatmap')).toBeInTheDocument();
  });

  it('supports date range, hide/show + reorder + reset preferences', async () => {
    renderDash();
    await waitFor(() => expect(screen.getByTestId('widget-entries')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Date range'), { target: { value: '7d' } });
    expect((localStorage.getItem('memoirly-dashboard-prefs') ?? '')).toContain('7d');
    fireEvent.click(screen.getByLabelText('Widget mood'));
    expect(localStorage.getItem('memoirly-dashboard-prefs')).not.toContain('"mood"');
    fireEvent.click(screen.getByLabelText('Move mood up'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset layout' }));
    expect(localStorage.getItem('memoirly-dashboard-prefs')).toContain('"mood"');
  });

  it('shows error + retry on failed load', async () => {
    const failing = { ...source, listEntries: async () => { throw new Error('load failed'); } };
    render(<MemoryRouter><DashboardScreen source={failing} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Error: load failed')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
