import { requireNativeModule } from 'expo';
import type { Directory } from 'expo-file-system';
import { Platform } from 'react-native';

// Keeps a folder that exists, and what's in it, out of the phone's backups. iOS backs up the
// document directory unless it's told not to, which expo-file-system can't do, so this is a
// native module of our own (modules/backup-exclusion). iOS can drop the mark, so set it again
// whenever the folder is used. Android's backups only ever have shared preferences in them:
// expo-secure-store's config plugin sets that in the manifest.
export function keepOutOfBackups(folder: Directory) {
  if (Platform.OS !== 'ios') return;
  requireNativeModule<{ exclude(uri: string): void }>('BackupExclusion').exclude(folder.uri);
}
