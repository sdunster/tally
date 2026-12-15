import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

type Params = (SQLInputValue | SQLInputValue[] | Record<string, SQLInputValue>)[];

// expo-sqlite takes parameters one by one, as an array, or by name.
function spread(params: Params): SQLInputValue[] {
  if (params.length === 1 && Array.isArray(params[0])) return params[0];
  return params as SQLInputValue[];
}

// An in-memory database with the parts of expo-sqlite's API the app's stores use, on Node's
// own SQLite, so tests run the real SQL and migrations.
export function testDatabase(): SQLiteDatabase {
  const raw = new DatabaseSync(':memory:');
  const transaction = async (task: (txn: SQLiteDatabase) => Promise<void>) => {
    raw.exec('BEGIN EXCLUSIVE');
    try {
      await task(db);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  };
  const db = {
    execAsync: async (sql: string) => raw.exec(sql),
    runAsync: async (sql: string, ...params: Params) => raw.prepare(sql).run(...spread(params)),
    getFirstAsync: async (sql: string, ...params: Params) => raw.prepare(sql).get(...spread(params)) ?? null,
    getAllAsync: async (sql: string, ...params: Params) => raw.prepare(sql).all(...spread(params)),
    prepareAsync: async (sql: string) => {
      const statement = raw.prepare(sql);
      return {
        executeAsync: async (...params: Params) => statement.run(...spread(params)),
        finalizeAsync: async () => {},
      };
    },
    withTransactionAsync: (task: () => Promise<void>) => transaction(task),
    withExclusiveTransactionAsync: transaction,
  } as unknown as SQLiteDatabase;
  return db;
}
