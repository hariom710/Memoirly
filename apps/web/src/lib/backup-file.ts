/**
 * Read a backup with a byte counter so an oversized file is rejected while it
 * streams, before a full string is allocated. JSON.parse still needs the whole
 * text, so the configured cap remains the effective memory bound.
 */
export async function readBackupText(file: File, limit: number): Promise<{ text: string; size: number }> {
  if (typeof file.stream !== 'function') {
    if (file.size > limit) throw new Error(`Backup file is too large (limit ${Math.floor(limit / (1024 * 1024))} MB)`);
    return { text: await file.text(), size: file.size };
  }
  const reader = file.stream().getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error(`Backup file is too large (limit ${Math.floor(limit / (1024 * 1024))} MB)`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(bytes), size };
}
