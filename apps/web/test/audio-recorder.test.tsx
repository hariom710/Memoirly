import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AudioRecorder } from '../src/components/AttachmentPreview.js';
import type { JournalSource } from '../src/lib/journal-source.js';

const noopSource = { createAttachment: vi.fn(async () => ({ id: 'a', kind: 'attachment' as const, value: { date: '2026-01-01', name: 'r.webm', sizeBytes: 0, mimeType: 'audio/webm', createdAt: '' } })), createChunk: vi.fn(), bindAttachmentManifest: vi.fn(), } as unknown as JournalSource;

let tracksStopped = false;

function installMicMocks() {
  tracksStopped = false;
  const track = { stop: () => { tracksStopped = true; }, kind: 'audio' };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  (navigator as unknown as { mediaDevices: { getUserMedia: () => Promise<unknown> } }).mediaDevices = {
    getUserMedia: vi.fn(async () => stream),
  };
  class MockMediaRecorder {
    state = 'inactive';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(public s: unknown) {}
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x'], { type: 'audio/webm' }) }); this.onstop?.(); }
  }
  (globalThis as unknown as { MediaRecorder: typeof MockMediaRecorder }).MediaRecorder = MockMediaRecorder;
}

beforeEach(installMicMocks);
afterEach(cleanup);

describe('AudioRecorder lifecycle with automated microphone mocks (M6)', () => {
  it('idle -> recording -> stop; stops mic tracks on cleanup', async () => {
    render(<AudioRecorder source={noopSource} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.getByTestId('audio-recorder')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Record'));
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: true }));
    // cancel stops resources + tracks
    fireEvent.click(screen.getByText(/Stop & discard/i));
    await waitFor(() => expect(tracksStopped).toBe(true));
  });
});