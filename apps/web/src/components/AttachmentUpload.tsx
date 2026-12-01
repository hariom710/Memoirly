import { useState, useCallback } from 'react';
import { Card, Label, Input, Button } from './ui.js';

/** File type categories for validation. */
const FILE_CATEGORIES = {
  image: ['image/apng', 'image/avif', 'image/gif', 'image/jpeg', 'image/pjpeg', 'image/png', 'image/svg+xml', 'image/tiff', 'image/webp'],
  pdf: ['application/pdf'],
  document: [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text',
    'text/plain',
    'text/html',
  ],
  audio: ['audio/mp3', 'audio/wav', 'audio/ogg', 'audio/m4a', 'audio/webm'],
} as const;

/** All accepted MIME types for the upload input. */
const ACCEPTED_MIME_TYPES = [
  ...FILE_CATEGORIES.image,
  ...FILE_CATEGORIES.pdf,
  ...FILE_CATEGORIES.document,
  ...FILE_CATEGORIES.audio,
].join(',');

/** Maximum attachment size: 50 MiB (same as vault MAX_ATTACHMENT_BYTES). */
const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

/** Attachment upload component. */
export function AttachmentUpload({
  dataSource,
  onAttach,
  onError,
}: {
  dataSource: import('../lib/data-source.js').LocalDataSource;
  onAttach: (attachmentId: string) => void;
  onError: (message: string) => void;
}) {
  const [message, setMessage] = useState('');

  const handleFileSelect = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      // File size check
      if (file.size > MAX_ATTACHMENT_BYTES) {
        onError(`File is too large: ${formatBytes(file.size)} (max ${formatBytes(MAX_ATTACHMENT_BYTES)})`);
        return;
      }

      // MIME type check
      const acceptedTypes = new Set(ACCEPTED_MIME_TYPES.split(',').filter((t) => t));
      if (!acceptedTypes.has(file.type) && file.type) {
        onError(
          `Unsupported file type: ${file.type}. Accepted types: images, PDFs, documents, audio files.`,
        );
        return;
      }

      setMessage('Uploading attachment…');

      try {
        // Read file as ArrayBuffer
        const arrayBuffer = await file.arrayBuffer();
        const content = new Uint8Array(arrayBuffer);

        // Determine name and MIME type
        const name = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment';
        const mimeType = file.type || 'application/octet-stream';

        // Create the attachment in the vault
        const result = await dataSource.createAttachment(
          '', // date will be set by the caller
          name,
          content.length,
          mimeType,
        );

        // TODO: Create chunks for the attachment
        // For now, we create the attachment metadata only.
        // Full chunked storage would require iterating over the content in MAX_CHUNK_BYTES-sized chunks.
        setMessage(`Attachment "${name}" added (ID: ${result.id}).`);
        onAttach(result.id);
      } catch (error: any) {
        const msg = error instanceof Error ? error.message : 'Could not add attachment';
        onError(msg);
      }
    },
    [dataSource, onAttach, onError],
  );

  const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-4">
      {message && (
        <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>
      )}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Attachments</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="attachment">Attachments</Label>
          <Input
            id="attachment"
            type="file"
            multiple
            accept={ACCEPTED_MIME_TYPES}
            onChange={handleFileSelect}
          />
        </div>
        <Button onClick={() => document.getElementById('attachment')?.click()}>
          {message ? 'Processing' : 'Attach'}
        </Button>
      </Card>
    </div>
  );
}