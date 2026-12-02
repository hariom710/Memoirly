import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AttachmentUpload } from '../src/components/AttachmentUpload.js';
import { AttachmentGallery, AttachmentPreviewDialog, AudioRecorder } from '../src/components/AttachmentPreview.js';
import { AttachmentManager } from '../src/components/AttachmentManager.js';
import { attachmentCategory, formatBytes, uploadFile, validateFile } from '../src/lib/attachments.js';
import type { JournalSource } from '../src/lib/journal-source.js';
import type { AttachmentValue } from '@memoirly/vault';

function file(name: string, type: string, size: number): File {
  const f = new File([new Uint8Array(size)], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

const value = (name: string, mime: string, sizeBytes: number): AttachmentValue => ({
  date: '2026-06-01', name, sizeBytes, mimeType: mime, createdAt: new Date().toISOString(),
});

function mockSource(overrides: Partial<JournalSource> = {}): JournalSource {
  const chunks = new Map<string, Uint8Array>();
  const base = {
    createAttachment: vi.fn(async (_d: string, name: string, size: number, mime: string, thumb?: string) => ({
      id: `att-${name}`, kind: 'attachment' as const, value: { ...value(name, mime, size), thumbnailBase64: thumb },
    })),
    createChunk: vi.fn(async (id: string, _i: number, _t: number, part: Uint8Array) => {
      chunks.set(id, part.slice());
      return { id: `chunk-${id}`, value: {} as never };
    }),
    bindAttachmentManifest: vi.fn(async (id: string) => ({ ...value(id, 'application/octet-stream', 0) })),
    deleteAttachment: vi.fn(async () => 1),
    moveAttachmentToTrash: vi.fn(async (id: string) => id),
    reconstructAttachment: vi.fn(async () => new Uint8Array([1, 2, 3])),
    listAttachments: vi.fn(async () => []),
    listAttachmentTrash: vi.fn(async () => []),
    restoreAttachmentFromTrash: vi.fn(async () => ({ id: 'x', value: value('x', 'text/plain', 1) })),
    permanentlyDeleteAttachmentTrash: vi.fn(async () => {}),
  };
  return { ...base, ...overrides } as unknown as JournalSource;
}

describe('attachment UI helpers', () => {
  it('validates size, type, empty files and duplicates', () => {
    expect(validateFile(file('ok.png', 'image/png', 100))).toBeNull();
    expect(validateFile(file('big.png', 'image/png', 51 * 1024 * 1024))).toMatch(/too large/);
    expect(validateFile(file('bad.exe', 'application/x-msdownload', 10))).toMatch(/unsupported type/);
    expect(validateFile(file('empty.txt', 'text/plain', 0))).toMatch(/empty/);
    expect(validateFile(file('dup.txt', 'text/plain', 1), ['dup.txt'])).toMatch(/already attached/);
  });

  it('categorises MIME types and formats sizes', () => {
    expect(attachmentCategory('image/png')).toBe('image');
    expect(attachmentCategory('application/pdf')).toBe('pdf');
    expect(attachmentCategory('audio/webm')).toBe('audio');
    expect(attachmentCategory('text/plain')).toBe('document');
    expect(attachmentCategory('unknown/thing')).toBe('other');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('uploadFile persists actual binary content and cleans up on failure', async () => {
    const source = mockSource();
    const result = await uploadFile(source, file('data.bin', 'application/octet-stream', 3), { date: '2026-06-01' });
    expect(result.id).toBe('att-data.bin');
    expect(source.createChunk).toHaveBeenCalled();
    expect(source.bindAttachmentManifest).toHaveBeenCalled();

    const failing = mockSource({
      createChunk: vi.fn(async () => { throw new Error('disk full'); }),
    });
    await expect(uploadFile(failing, file('fail.bin', 'application/octet-stream', 3), { date: '2026-06-01' })).rejects.toThrow('disk full');
    expect(failing.deleteAttachment).toHaveBeenCalledWith('att-fail.bin');
  });

  it('uploadFile cancels and cleans up partial writes', async () => {
    const controller = new AbortController();
    const source = mockSource({
      createChunk: vi.fn(async () => { controller.abort(); return { id: 'x', value: {} as never }; }),
    });
    await expect(uploadFile(source, file('cancel.bin', 'application/octet-stream', 3), { date: '2026-06-01', signal: controller.signal })).rejects.toThrow();
    expect(source.deleteAttachment).toHaveBeenCalled();
  });
});

describe('attachment UI components', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('renders a drag-and-drop zone and a multi-file input', () => {
    render(<AttachmentUpload source={mockSource()} onAttach={() => {}} onError={() => {}} />);
    expect(screen.getByTestId('attachment-dropzone')).toBeInTheDocument();
    const input = screen.getByLabelText('Choose files');
    expect(input).toHaveAttribute('multiple');
  });

  it('rejects invalid files with clear errors and does not upload', async () => {
    const source = mockSource();
    const onError = vi.fn();
    render(<AttachmentUpload source={source} onAttach={() => {}} onError={onError} />);
    fireEvent.change(screen.getByLabelText('Choose files'), { target: { files: [file('huge.png', 'image/png', 60 * 1024 * 1024)] } });
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/too large/));
    expect(source.createAttachment).not.toHaveBeenCalled();
  });

  it('shows an image gallery with preview and remove actions', () => {
    const items = [{ id: 'a', value: value('photo.png', 'image/png', 100) }];
    render(<AttachmentGallery items={items} onOpen={() => {}} onRemove={() => {}} />);
    expect(screen.getByTestId('photo-gallery')).toBeInTheDocument();
    expect(screen.getByText('photo.png')).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByText('Remove')).toBeInTheDocument();
  });

  it('shows a meaningful empty gallery state', () => {
    render(<AttachmentGallery items={[]} onOpen={() => {}} onRemove={() => {}} />);
    expect(screen.getByText(/No photos attached/)).toBeInTheDocument();
  });

  it('shows a document fallback with explicit download', async () => {
    const source = mockSource();
    const items = [{ id: 'a', value: value('notes.txt', 'text/plain', 100) }];
    render(<AttachmentPreviewDialog source={source} items={items} index={0} onClose={() => {}} onNavigate={() => {}} onDelete={() => {}} />);
    await waitFor(() => expect(screen.getByText(/No safe inline preview/)).toBeInTheDocument());
    expect(screen.getByText('Download to view')).toBeInTheDocument();
  });

  it('supports keyboard navigation in the preview dialog', async () => {
    const source = mockSource();
    const items = [
      { id: 'a', value: value('a.txt', 'text/plain', 1) },
      { id: 'b', value: value('b.txt', 'text/plain', 1) },
    ];
    const onNavigate = vi.fn();
    render(<AttachmentPreviewDialog source={source} items={items} index={0} onClose={() => {}} onNavigate={onNavigate} onDelete={() => {}} />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onNavigate).toHaveBeenCalledWith(1);
    fireEvent.keyDown(window, { key: 'Escape' });
  });

  it('renders audio recorder in idle state', () => {
    render(<AudioRecorder source={mockSource()} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.getByTestId('audio-recorder')).toBeInTheDocument();
    expect(screen.getByText('Record')).toBeInTheDocument();
  });

  it('renders storage summary and attachment trash recovery', async () => {
    const trash = [{ id: 't1', attachmentId: 'a', attachment: value('old.txt', 'text/plain', 10) }];
    const source = mockSource({
      listAttachments: vi.fn(async () => [{ id: 'a', value: value('active.txt', 'text/plain', 20) }]),
      listAttachmentTrash: vi.fn(async () => trash),
    });
    render(<AttachmentManager source={source} />);
    await waitFor(() => expect(screen.getByTestId('storage-summary')).toHaveTextContent('1 attachment'));
    expect(screen.getByText('old.txt')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Restore'));
    await waitFor(() => expect(source.restoreAttachmentFromTrash).toHaveBeenCalledWith('t1'));
  });

  it('requires confirmation before permanent deletion', async () => {
    const source = mockSource({
      listAttachmentTrash: vi.fn(async () => [{ id: 't1', attachmentId: 'a', attachment: value('old.txt', 'text/plain', 10) }]),
    });
    render(<AttachmentManager source={source} />);
    await waitFor(() => expect(screen.getByText('Delete forever')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Delete forever'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Confirm delete'));
    await waitFor(() => expect(source.permanentlyDeleteAttachmentTrash).toHaveBeenCalledWith('t1'));
  });
});
