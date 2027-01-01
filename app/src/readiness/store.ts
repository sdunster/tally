import type { SQLiteDatabase } from 'expo-sqlite';

import { getState, setState } from '@/contacts/db';

import type { Draft } from './types';

// The check in progress, in tally.db's sync_state, which is emptied on signing out.
const KEY = 'readiness.draft';

export async function readDraft(db: SQLiteDatabase): Promise<Draft | null> {
  const stored = await getState(db, KEY);
  return stored ? (JSON.parse(stored) as Draft) : null;
}

export function saveDraft(db: SQLiteDatabase, draft: Draft | null): Promise<void> {
  return setState(db, { [KEY]: draft && JSON.stringify(draft) });
}
