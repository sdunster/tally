import type { SQLiteDatabase } from 'expo-sqlite';

import type { GraphQLRequest } from '@/api/graphql';
import type { Asset } from '@/uploads/types';
import { resolveApiUrl } from '@/uploads/url';

import type { Disk } from './disk';
import {
  dropUnusedFiles,
  markFailed,
  markStored,
  photoKey,
  wantedFiles,
  type FileKind,
  type WantedFile,
} from './files';
import { readRecord } from './store';
import type { SyncType } from './types';

const AT_ONCE = 3;
// After this many failures in a row it's the connection, or a full phone, not the files.
const GIVE_UP_AFTER = 5;
// A photo's link has to last long enough to be used.
const LINK_MARGIN_MS = 5 * 60 * 1000;

// Asks the server for links that work now.
export type FileLinks = {
  pdf(documentId: string): Promise<string>;
  // A record's photos, by asset ID.
  photos(type: SyncType, recordId: string): Promise<Map<string, string>>;
};

export function createFileLinks(request: GraphQLRequest): FileLinks {
  return {
    async pdf(id) {
      const data = await request<{ documentDownload: { url: string } }>(
        'query TallyOfflinePdf($id: ID!) { documentDownload(id: $id) { url } }',
        { id },
      );
      return data.documentDownload.url;
    },
    async photos(type, id) {
      const field = type === 'MAP_PIN' ? 'mapPin' : 'equipment';
      const data = await request<{ record: { photos: { id: string; url: string | null }[] } | null }>(
        `query TallyOfflinePhotos($id: ID!) { record: ${field}(id: $id) { photos { id url(variant: DISPLAY) } } }`,
        { id },
      );
      return new Map((data.record?.photos ?? []).flatMap((p) => (p.url ? [[p.id, p.url]] : [])));
    },
  };
}

// Whether a photo's link, as it was synced, still works: they last a day or two, and say
// when they end (`e`, in Unix seconds).
export function linkWorks(url: string, now: number): boolean {
  const expires = /[?&]e=(\d+)/.exec(url)?.[1];
  return expires != null && Number(expires) * 1000 > now + LINK_MARGIN_MS;
}

// Only characters that mean the same in a path and a URL, so a name read back from the disk
// is the one that was stored.
function fileName(key: string, kind: FileKind): string {
  return `${key.replace(/[^A-Za-z0-9-]/g, '_')}.${kind === 'pdf' ? 'pdf' : 'webp'}`;
}

type Download = { db: SQLiteDatabase; disk: Disk; links: FileLinks };

// Deletes the files that nothing links to any more: their records were deleted or changed,
// or the user left the unit.
export async function tidyFiles({ db, disk }: Pick<Download, 'db' | 'disk'>) {
  const names = disk.list();
  const keep = await dropUnusedFiles(db, new Set(names));
  for (const name of names) if (!keep.has(name)) disk.remove(name);
}

// Downloads the files of these kinds that aren't on the phone yet, a few at a time. One that
// fails is noted and tried again by a later call. Free of React, as the sync is.
export async function downloadFiles(
  { db, disk, links }: Download,
  kinds: FileKind[],
  { signal, onFile }: { signal: AbortSignal; onFile?: () => void },
): Promise<void> {
  const queue = await wantedFiles(db, kinds, Date.now());
  const fresh = new Map<string, Promise<Map<string, string>>>();
  let failures = 0;

  // Null when the record, or its link to the file, has gone since: the next sync sorts it out.
  const linkFor = async ({ key, kind, type, recordId }: WantedFile): Promise<string | null> => {
    if (kind === 'pdf') return links.pdf(recordId);
    const record = await readRecord<{ photos: Asset[] }>(db, type, recordId);
    const asset = record?.photos.find((p) => photoKey(p.id) === key);
    if (!asset) return null;
    if (asset.displayUrl && linkWorks(asset.displayUrl, Date.now())) return asset.displayUrl;
    // One request gets the links of all the record's photos.
    const asked = fresh.get(recordId) ?? links.photos(type, recordId);
    fresh.set(recordId, asked);
    return (await asked).get(asset.id) ?? null;
  };

  const worker = async () => {
    for (;;) {
      const file = signal.aborted || failures >= GIVE_UP_AFTER ? undefined : queue.shift();
      if (!file) return;
      const name = fileName(file.key, file.kind);
      let bytes: number;
      try {
        const link = await linkFor(file);
        if (signal.aborted) return;
        if (!link) continue;
        bytes = await disk.download(resolveApiUrl(link), name, signal);
        if (bytes === 0) throw new Error('The file was empty');
      } catch (e) {
        if (signal.aborted) return;
        failures++;
        await markFailed(db, file, e instanceof Error ? e.message : 'Download failed', Date.now());
        onFile?.();
        continue;
      }
      // Finished as it was cancelled: signing out may be about to clear the list.
      if (signal.aborted) return;
      failures = 0;
      await markStored(db, file, name, bytes);
      onFile?.();
    }
  };
  // Each is waited for even if one throws, so nothing is still writing afterwards.
  const ended = await Promise.allSettled(Array.from({ length: AT_ONCE }, worker));
  const broken = ended.find((r) => r.status === 'rejected');
  if (broken) throw broken.reason;
}

// Runs the downloads one pass at a time. Asking during a pass makes another follow it, and
// cuts the current one short only if it's downloading something no longer allowed: a sync
// finishing mustn't restart a large PDF.
export class FileQueue {
  private kinds: FileKind[] = [];
  private again = false;
  private active: Promise<void> | null = null;
  private pass: { kinds: FileKind[]; controller: AbortController } | null = null;

  constructor(
    private readonly download: Download,
    private readonly on: { change: () => void; downloading: (busy: boolean) => void },
  ) {}

  // Tidies up, then downloads these kinds. No kinds means only tidying.
  run(kinds: FileKind[]): Promise<void> {
    this.kinds = kinds;
    this.again = true;
    if (this.pass?.kinds.some((k) => !kinds.includes(k))) this.pass.controller.abort();
    this.active ??= this.passes();
    return this.active;
  }

  // Cancels what's running and waits until it has stopped.
  async stop(): Promise<void> {
    this.again = false;
    this.kinds = [];
    this.pass?.controller.abort();
    await this.active;
  }

  private async passes() {
    while (this.again) {
      this.again = false;
      const pass = { kinds: this.kinds, controller: new AbortController() };
      this.pass = pass;
      try {
        await tidyFiles(this.download);
        this.on.change();
        if (pass.kinds.length && !pass.controller.signal.aborted) {
          this.on.downloading(true);
          await downloadFiles(this.download, pass.kinds, {
            signal: pass.controller.signal,
            onFile: this.on.change,
          });
        }
      } catch {
        // The database or disk refused. The next sync asks again.
      } finally {
        this.pass = null;
        this.on.downloading(false);
      }
    }
    // With no wait since `again` was checked, so a request can't fall in between.
    this.active = null;
  }
}
