import type { SQLiteDatabase } from 'expo-sqlite';

import type { WifiNetwork } from './types';

export type StoredWifi = { version: string; networks: WifiNetwork[] };

// The last list downloaded, kept so the networks show offline. One row, replaced whole.
export async function readWifi(db: SQLiteDatabase): Promise<StoredWifi | null> {
  const row = await db.getFirstAsync<{ version: string; networks: string }>(
    'SELECT version, networks FROM wifi WHERE id = 1',
  );
  return row ? { version: row.version, networks: JSON.parse(row.networks) as WifiNetwork[] } : null;
}

export async function writeWifi(db: SQLiteDatabase, stored: StoredWifi) {
  await db.runAsync(
    'INSERT OR REPLACE INTO wifi (id, version, networks) VALUES (1, ?, ?)',
    stored.version,
    JSON.stringify(stored.networks),
  );
}

export async function clearWifi(db: SQLiteDatabase) {
  await db.runAsync('DELETE FROM wifi');
}
