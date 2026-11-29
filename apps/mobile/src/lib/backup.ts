import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Same shape as the web /account/export payload: ciphertext only. */
export interface EncryptedBackup {
  username: string;
  envelope: unknown;
  entries: unknown[];
}

export async function exportEncryptedBackup(backup: EncryptedBackup): Promise<void> {
  const file = new File(Paths.cache, `memoirly-${backup.username}.json`);
  await file.write(JSON.stringify(backup));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  }
}
