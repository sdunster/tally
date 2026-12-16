import { Directory, File, Paths } from 'expo-file-system';

import { keepOutOfBackups } from './backups';

// Where downloaded files are kept. The phone's storage; tests use a fake.
export interface Disk {
  // The names of the files there.
  list(): string[];
  remove(name: string): void;
  // Downloads to `name`, replacing what's there, and returns its size.
  download(url: string, name: string, signal: AbortSignal): Promise<number>;
  // Deletes everything.
  clear(): void;
}

// In the document directory, which the system doesn't clear when space runs low as it does
// the cache. Kept out of backups, as it can all be downloaded again.
const directory = () => new Directory(Paths.document, 'offline');

// PDFs opened from Documents, under their own names: see `openPdf`.
export const openedPdfs = () => new Directory(Paths.cache, 'documents');

// Where a stored file is now. Worked out each time: an app update can move the directory.
export function fileUri(name: string): string {
  return new File(directory(), name).uri;
}

export const phoneDisk: Disk = {
  list() {
    const dir = directory();
    if (!dir.exists) return [];
    keepOutOfBackups(dir);
    return dir.list().map((f) => f.name);
  },
  remove(name) {
    const file = new File(directory(), name);
    if (file.exists) file.delete();
  },
  async download(url, name, signal) {
    const dir = directory();
    if (!dir.exists) dir.create({ intermediates: true });
    keepOutOfBackups(dir);
    const file = await File.downloadFileAsync(url, new File(dir, name), { idempotent: true, signal });
    return file.size;
  },
  clear() {
    for (const dir of [directory(), openedPdfs()]) if (dir.exists) dir.delete();
  },
};
