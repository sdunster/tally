import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate, writeTransaction } from '@/contacts/db';
import { testDatabase } from '@/testing/sqlite';

import type { Disk } from '../disk';
import { createFileLinks, downloadFiles, FileQueue, linkWorks, tidyFiles, type FileLinks } from '../downloads';
import { DEFAULT_SETTINGS, fileTotals, forgetFiles, readSettings, wantedFiles, writeSettings } from '../files';
import { sqliteStore, type OfflineStore } from '../store';
import type { RemovedRecord, ScopeState, StoredRecord, SyncType } from '../types';

jest.mock('@/api/config', () => ({ apiConfig: { graphqlUrl: 'https://api.example.com/graphql' } }));
jest.mock('expo-file-system', () => ({}));

const MINUTE = 60 * 1000;
const inADay = () => Math.floor(Date.now() / 1000) + 86400;
const photo = (id: string, expires = inADay()) => ({
  id,
  ready: true,
  displayUrl: `/media/${id}/display?e=${expires}&s=x`,
});
const pin = (id: string, ...photos: object[]): StoredRecord => ({ type: 'MAP_PIN', id, data: { id, photos } });
const equipment = (id: string, ...photos: object[]): StoredRecord => ({ type: 'EQUIPMENT', id, data: { id, photos } });
const pdf = (id: string, version = 1, byteSize = 100): StoredRecord => ({
  type: 'DOCUMENT',
  id,
  data: { id, version, file: { fileName: 'Flood plan.pdf', byteSize } },
});

// A disk in memory. `fail` makes a download fail; `hold` makes it wait to be cancelled.
class FakeDisk implements Disk {
  files = new Map<string, string>();
  asked: string[] = [];
  fail = (_url: string) => false;
  hold = (_url: string) => false;
  size = 10;
  list() {
    return [...this.files.keys()];
  }
  remove(name: string) {
    this.files.delete(name);
  }
  async download(url: string, name: string, signal: AbortSignal) {
    this.asked.push(url);
    if (this.hold(url)) {
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted'))));
    }
    if (this.fail(url)) throw new Error('No connection');
    this.files.set(name, url);
    return this.size;
  }
  clear() {
    this.files.clear();
  }
}

describe('downloading files', () => {
  let db: SQLiteDatabase;
  let store: OfflineStore;
  let disk: FakeDisk;
  let links: jest.Mocked<FileLinks>;

  beforeEach(async () => {
    db = testDatabase();
    await migrate(db);
    store = sqliteStore(db);
    disk = new FakeDisk();
    links = {
      pdf: jest.fn(async (id: string) => `https://files.example.com/${id}`),
      photos: jest.fn(async (_type: SyncType, _id: string) => new Map([['a1', '/media/a1/display?fresh']])),
    };
  });
  afterEach(() => jest.restoreAllMocks());

  const state = (scope: string): ScopeState => ({
    scope,
    name: scope,
    types: '',
    cursor: 'c',
    generation: 1,
    snapshotting: false,
    lastSyncedAt: 1,
  });
  const sync = (upserts: StoredRecord[], removed: RemovedRecord[] = [], scope = 'L1') =>
    store.writePage({ scope, upserts, removed, generation: 1, state: state(scope) });
  const download = (kinds: ('photo' | 'pdf')[] = ['photo', 'pdf'], signal = new AbortController().signal) =>
    downloadFiles({ db, disk, links }, kinds, { signal });
  const wanted = async () => (await wantedFiles(db, ['photo', 'pdf'], Date.now())).map((f) => f.key);
  const totals = () => fileTotals(db);

  it('downloads only the kinds asked for, and a photo on two records once', async () => {
    await sync([pin('p1', photo('a1')), equipment('e1', photo('a1'), photo('a2')), pdf('d1')]);
    expect(await totals()).toMatchObject({ photo: { files: 2, bytes: 0 }, pdf: { files: 1, bytes: 100 } });

    await download(['photo']);
    expect(disk.asked).toHaveLength(2);
    expect(disk.asked[0]).toMatch(/^https:\/\/api\.example\.com\/media\/a1\/display\?e=/);
    expect(await wanted()).toEqual(['pdf:d1:1']);

    await download();
    expect(disk.asked).toHaveLength(3);
    expect(await wanted()).toEqual([]);
    expect(await totals()).toMatchObject({ photo: { stored: 2 }, pdf: { stored: 1 }, usedBytes: 30 });
  });

  it('asks for a fresh link when a photo’s has expired, once for the record', async () => {
    links.photos.mockResolvedValue(
      new Map([
        ['a1', '/media/a1/display?fresh'],
        ['a2', '/media/a2/display?fresh'],
      ]),
    );
    await sync([pin('p1', photo('a1', 1), photo('a2', 1))]);
    await download();
    expect(links.photos).toHaveBeenCalledTimes(1);
    expect(links.photos).toHaveBeenCalledWith('MAP_PIN', 'p1');
    expect(disk.asked.sort()).toEqual([
      'https://api.example.com/media/a1/display?fresh',
      'https://api.example.com/media/a2/display?fresh',
    ]);
  });

  it('tries a failed file again after a wait that doubles', async () => {
    const start = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(start);
    disk.fail = () => true;
    await sync([pdf('d1')]);
    await download();
    expect(await totals()).toMatchObject({ pdf: { files: 1, stored: 0, failed: 1 } });
    expect(await wanted()).toEqual([]);

    now.mockReturnValue(start + MINUTE);
    expect(await wanted()).toEqual(['pdf:d1:1']);
    await download();
    now.mockReturnValue(start + 2 * MINUTE);
    expect(await wanted()).toEqual([]);
    now.mockReturnValue(start + 3 * MINUTE);
    disk.fail = () => false;
    await download();
    expect(await totals()).toMatchObject({ pdf: { stored: 1, failed: 0 } });
  });

  it('gives up for now when everything is failing', async () => {
    disk.fail = () => true;
    await sync(Array.from({ length: 50 }, (_, i) => pdf(`d${i}`)));
    await download();
    expect(disk.asked.length).toBeLessThan(10);
  });

  it('counts an empty file as a failure', async () => {
    disk.size = 0;
    await sync([pdf('d1')]);
    await download();
    expect(await totals()).toMatchObject({ pdf: { stored: 0, failed: 1 } });
  });

  it('deletes a file once nothing links to it', async () => {
    await sync([pin('p1', photo('a1')), equipment('e1', photo('a1')), pdf('d1')]);
    await sync([pdf('d2')], [], 'L2');
    await download();
    expect(disk.files.size).toBe(3);

    // Still on the equipment.
    await sync([], [{ type: 'MAP_PIN', id: 'p1' }]);
    await tidyFiles({ db, disk });
    expect(disk.files.size).toBe(3);

    // Taken off the equipment, a new version of one PDF, and the other's unit left.
    await sync([equipment('e1'), pdf('d1', 2)]);
    await store.dropScope('L2');
    await tidyFiles({ db, disk });
    expect(disk.files.size).toBe(0);
    expect(await wanted()).toEqual(['pdf:d1:2']);
  });

  it('downloads again what has gone missing, and deletes what it doesn’t know', async () => {
    await sync([pdf('d1')]);
    await download();
    disk.files.clear();
    disk.files.set('half-downloaded.pdf', '');
    await tidyFiles({ db, disk });
    expect(disk.files.size).toBe(0);
    expect(await wanted()).toEqual(['pdf:d1:1']);
  });

  it('forgets the files and settings on signing out', async () => {
    await sync([pdf('d1')]);
    await writeSettings(db, { pdfs: true, photos: true, wifiOnly: false });
    expect(await readSettings(db)).toEqual({ pdfs: true, photos: true, wifiOnly: false });
    await download();
    await store.clear();
    expect(await readSettings(db)).toEqual(DEFAULT_SETTINGS);
    expect(await totals()).toMatchObject({ pdf: { files: 0 }, usedBytes: 0 });
  });

  describe('the queue', () => {
    const busy: boolean[] = [];
    const queue = () => new FileQueue({ db, disk, links }, { change: () => {}, downloading: (b) => void busy.push(b) });
    const started = async (n: number) => {
      while (disk.asked.length < n) await new Promise((r) => setTimeout(r, 1));
    };

    it('carries on with a download when asked again, then picks up what’s new', async () => {
      let release = () => {};
      const gate = new Promise<void>((r) => (release = r));
      links.pdf.mockImplementation(async (id) => {
        if (id === 'd1') await gate;
        return id;
      });
      await sync([pdf('d1')]);
      const q = queue();
      const first = q.run(['pdf']);
      while (!links.pdf.mock.calls.length) await new Promise((r) => setTimeout(r, 1));
      await sync([pdf('d2')]);
      void q.run(['pdf']);
      release();
      await first;
      expect(links.pdf.mock.calls.map(([id]) => id)).toEqual(['d1', 'd2']);
      expect(await totals()).toMatchObject({ pdf: { stored: 2 } });
    });

    it('cancels what’s no longer allowed, without calling it a failure', async () => {
      disk.hold = () => true;
      await sync([pdf('d1')]);
      const q = queue();
      void q.run(['pdf']);
      await started(1);
      await q.run([]);
      expect(await totals()).toMatchObject({ pdf: { stored: 0, failed: 0 } });
      expect(busy.at(-1)).toBe(false);
    });

    it('stops for signing out, and can start again', async () => {
      disk.hold = () => true;
      await sync([pdf('d1')]);
      const q = queue();
      void q.run(['pdf']);
      await started(1);
      await q.stop();
      await forgetFiles(db);
      disk.hold = () => false;
      await q.run(['pdf']);
      expect(await totals()).toMatchObject({ pdf: { stored: 1 } });
    });
  });

  it('never has two writes going at once', async () => {
    const order: string[] = [];
    const write = (name: string, fail = false) =>
      writeTransaction(db, async () => {
        order.push(`${name} starts`);
        await new Promise((r) => setTimeout(r, 2));
        order.push(`${name} ends`);
        if (fail) throw new Error(name);
      });
    const results = await Promise.allSettled([write('a', true), write('b')]);
    expect(order).toEqual(['a starts', 'a ends', 'b starts', 'b ends']);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
  });
});

describe('upgrading', () => {
  it('takes a new snapshot of units synced before files were noted', async () => {
    const db = testDatabase();
    await migrate(db);
    // As version 7 left it.
    await db.execAsync(`
      DROP TRIGGER offline_records_search_ad; DROP TABLE offline_search_fts; DROP TABLE offline_search;
      DROP TRIGGER offline_records_ad; DROP TABLE file_refs; DROP TABLE files; DROP TABLE file_settings;
      INSERT INTO offline_scopes VALUES ('L1', 'Kiama', '', 'cursor', 3, 0, 5);
      INSERT INTO offline_records VALUES ('DOCUMENT', 'd1', 'L1', '{}', 3);
      PRAGMA user_version = 7;
    `);
    await migrate(db);
    expect(await sqliteStore(db).scope('L1')).toMatchObject({ cursor: null, generation: 4, lastSyncedAt: 5 });
    expect(await db.getAllAsync('SELECT id FROM offline_records')).toHaveLength(1);
  });
});

describe('links', () => {
  it('knows when a photo’s link has ended', () => {
    const now = 1_000_000_000_000;
    expect(linkWorks('/media/a1/display?e=1000003600&s=x', now)).toBe(true);
    expect(linkWorks('/media/a1/display?e=1000000060&s=x', now)).toBe(false);
    expect(linkWorks('/media/a1/display', now)).toBe(false);
  });

  it('reads the server’s answers', async () => {
    const request = jest.fn();
    const links = createFileLinks(request);
    request.mockResolvedValueOnce({ documentDownload: { url: 'https://x/y' } });
    expect(await links.pdf('d1')).toBe('https://x/y');
    request.mockResolvedValueOnce({
      record: {
        photos: [
          { id: 'a1', url: '/a' },
          { id: 'a2', url: null },
        ],
      },
    });
    expect(await links.photos('EQUIPMENT', 'e1')).toEqual(new Map([['a1', '/a']]));
    expect(request.mock.lastCall?.[0]).toContain('record: equipment(id: $id)');
    request.mockResolvedValueOnce({ record: null });
    expect((await links.photos('MAP_PIN', 'p1')).size).toBe(0);
  });
});
