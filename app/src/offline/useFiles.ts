import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import type { GraphQLRequest } from '@/api/graphql';

import { phoneDisk } from './disk';
import { createFileLinks, FileQueue } from './downloads';
import {
  DEFAULT_SETTINGS,
  fileTotals,
  forgetFiles,
  NO_FILES,
  readSettings,
  writeSettings,
  type FileKind,
  type FileSettings,
  type FileTotals,
} from './files';

// The web preview has nowhere to keep files.
const SUPPORTED = Platform.OS !== 'web';

export type Files = {
  settings: FileSettings;
  // Null until they've been read from the phone, or where files can't be kept.
  totals: FileTotals | null;
  downloading: boolean;
  // Waiting for Wi-Fi, as the member asked.
  needsWifi: boolean;
  change: (settings: Partial<FileSettings>) => Promise<void>;
  // Deletes what's been downloaded, and turns downloading off so it isn't fetched again.
  removeAll: () => Promise<void>;
};

// Downloads the photos and PDFs that synced records link to, as the member's settings allow:
// after each sync, and when the settings or the connection change. `clear` is for signing
// out: it stops and deletes the files, before the store is cleared.
export function useFiles({
  db,
  request,
  signedIn,
  online,
  onWifi,
  version,
}: {
  db: SQLiteDatabase;
  request: GraphQLRequest;
  signedIn: boolean;
  online: boolean;
  onWifi: boolean;
  // Goes up when the stored records change.
  version: number;
}): { files: Files; clear: () => Promise<void> } {
  const [settings, setSettings] = useState<FileSettings | null>(null);
  const [totals, setTotals] = useState<FileTotals | null>(null);
  const [downloading, setDownloading] = useState(false);

  const queue = useMemo(
    () =>
      new FileQueue(
        { db, disk: phoneDisk, links: createFileLinks(request) },
        { change: () => void fileTotals(db).then(setTotals, () => {}), downloading: setDownloading },
      ),
    [db, request],
  );

  useEffect(() => {
    if (!SUPPORTED || !signedIn) return;
    let cancelled = false;
    readSettings(db).then(
      (found) => {
        if (!cancelled) setSettings(found);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, signedIn]);

  const { pdfs, photos, wifiOnly } = settings ?? DEFAULT_SETTINGS;
  const needsWifi = wifiOnly && !onWifi;
  const allowed = online && !needsWifi;
  const ready = signedIn && settings != null;
  // Asking again while it runs is fine: see FileQueue. Losing the connection, or turning a
  // setting off, stops those downloads straight away.
  useEffect(() => {
    if (!ready) return;
    const kinds: FileKind[] = allowed ? [...(photos ? ['photo' as const] : []), ...(pdfs ? ['pdf' as const] : [])] : [];
    void queue.run(kinds);
  }, [queue, ready, allowed, photos, pdfs, version]);

  const change = useCallback(
    async (changes: Partial<FileSettings>) => {
      const next = { pdfs, photos, wifiOnly, ...changes };
      setSettings(next);
      await writeSettings(db, next);
    },
    [db, pdfs, photos, wifiOnly],
  );

  const removeAll = useCallback(async () => {
    await change({ pdfs: false, photos: false });
    await queue.stop();
    await forgetFiles(db);
    phoneDisk.clear();
    setTotals(await fileTotals(db));
  }, [db, queue, change]);

  const clear = useCallback(async () => {
    if (!SUPPORTED) return;
    await queue.stop();
    phoneDisk.clear();
    setSettings(null);
    setTotals(null);
  }, [queue]);

  const files = useMemo(
    () => ({
      settings: { pdfs, photos, wifiOnly },
      totals: settings ? (totals ?? NO_FILES) : null,
      downloading,
      needsWifi,
      change,
      removeAll,
    }),
    [pdfs, photos, wifiOnly, settings, totals, downloading, needsWifi, change, removeAll],
  );
  return { files, clear };
}
