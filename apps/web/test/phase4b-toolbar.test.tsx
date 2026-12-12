import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announceSecurityReset } from '../src/lib/lock-events.js';
import {
  clearActionHistory,
  recordAction,
  useActionHistory,
} from '../src/lib/action-history.js';
import { AppShell } from '../src/components/AppShell.js';

vi.mock('../src/lib/vault-registry.js', () => ({ listVaultAliases: () => ({}) }));
vi.mock('../src/lib/profile-cache.js', () => ({
  getProfileName: () => '',
  subscribeProfileName: (listener: () => void) => { void listener; return () => {};
  },
}));

function SnapshotProbe() {
  const { canUndo, canRedo, busy } = useActionHistory();
  return <div data-testid="probe">{`${canUndo}|${canRedo}|${busy}`}</div>;
}

function renderShell() {
  return render(
    <AppShell mode="local" current="dashboard" onNavigate={() => {}} onLock={() => {}}>
      <SnapshotProbe />
    </AppShell>,
  );
}

afterEach(() => cleanup());

beforeEach(() => {
  clearActionHistory();
  localStorage.clear();
});

describe('Phase 4B toolbar and keyboard shortcuts', () => {
  it('disables both controls when no action is available', () => {
    renderShell();
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('enables Undo after an action is recorded and Redo after undo', async () => {
    renderShell();
    await act(async () => {
      recordAction({
        label: 'Edit',
        undo: () => Promise.resolve(),
        redo: () => Promise.resolve(),
      });
    });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(false));
    expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('Ctrl+Z undoes and Ctrl+Shift+Z redoes with normalized keys', async () => {
    const doc = { value: 'a' };
    renderShell();
    await act(async () => {
      recordAction({
        label: 'Edit',
        undo: async () => { doc.value = 'a'; },
        redo: async () => { doc.value = 'b'; },
      });
    });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(doc.value).toBe('a'));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(doc.value).toBe('b'));
  });

  it('Ctrl+Y redoes where appropriate', async () => {
    const doc = { value: 'a' };
    renderShell();
    await act(async () => {
      recordAction({
        label: 'Edit',
        undo: async () => { doc.value = 'a'; },
        redo: async () => { doc.value = 'b'; },
      });
    });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(doc.value).toBe('a'));
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    await waitFor(() => expect(doc.value).toBe('b'));
  });

  it('does not intercept shortcuts while typing in inputs, textareas or contenteditable', async () => {
    let undone = 0;
    renderShell();
    await act(async () => {
      recordAction({
        label: 'Edit',
        undo: async () => { undone += 1; },
        redo: async () => { undone += 1; },
      });
    });

    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const nested = document.createElement('span');
    editable.appendChild(nested);
    document.body.append(input, textarea, editable);

    fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(textarea, { key: 'Z', ctrlKey: true });
    fireEvent.keyDown(nested, { key: 'z', ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(undone).toBe(0));
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not prevent default when no application action is applicable', () => {
    renderShell();
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('clears controls on a security reset', async () => {
    renderShell();
    await act(async () => {
      recordAction({ label: 'Edit', undo: () => Promise.resolve(), redo: () => Promise.resolve() });
    });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(false));
    act(() => { announceSecurityReset(); });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true));
  });
});
