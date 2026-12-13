import type { SQLiteDatabase } from 'expo-sqlite';

import type { Slot, Usage } from './slots';

export type StoredTabBar = {
  slots: Slot[];
  usage: Usage;
  // Apps to put back in the tab bar once, as it lost them by mistake (see `migrate`).
  restore: string[];
};

export async function readTabBar(db: SQLiteDatabase): Promise<StoredTabBar> {
  const [slots, usage, restore] = await Promise.all([
    db.getAllAsync<{ app: string; pinned: number }>('SELECT app, pinned FROM tab_slots ORDER BY position'),
    db.getAllAsync<{ app: string; score: number; at: number }>('SELECT app, score, at FROM app_usage'),
    db.getAllAsync<{ app: string }>('SELECT app FROM tab_restore'),
  ]);
  return {
    slots: slots.map((row) => ({ app: row.app, pinned: row.pinned === 1 })),
    usage: Object.fromEntries(usage.map((row) => [row.app, { score: row.score, at: row.at }])),
    restore: restore.map((row) => row.app),
  };
}

export async function clearRestore(db: SQLiteDatabase, app: string) {
  await db.runAsync('DELETE FROM tab_restore WHERE app = ?', app);
}

// Without a transaction, which on web would clash with the contacts sync's. Either
// statement on its own still leaves a usable tab bar.
export async function writeSlots(db: SQLiteDatabase, slots: Slot[]) {
  if (slots.length) {
    await db.runAsync(
      `INSERT OR REPLACE INTO tab_slots (position, app, pinned) VALUES ${slots.map(() => '(?, ?, ?)').join(', ')}`,
      slots.flatMap((slot, position) => [position, slot.app, slot.pinned ? 1 : 0]),
    );
  }
  await db.runAsync('DELETE FROM tab_slots WHERE position >= ?', slots.length);
}

export async function writeUsage(db: SQLiteDatabase, app: string, entry: Usage[string]) {
  await db.runAsync(
    'INSERT INTO app_usage (app, score, at) VALUES (?, ?, ?) ON CONFLICT (app) DO UPDATE SET score = excluded.score, at = excluded.at',
    app,
    entry.score,
    entry.at,
  );
}

export async function clearUsage(db: SQLiteDatabase, app: string) {
  await db.runAsync('DELETE FROM app_usage WHERE app = ?', app);
}

export async function clearAllUsage(db: SQLiteDatabase) {
  await db.runAsync('DELETE FROM app_usage');
}

export async function clearTabBar(db: SQLiteDatabase) {
  await db.execAsync('DELETE FROM tab_slots; DELETE FROM app_usage; DELETE FROM tab_restore;');
}
