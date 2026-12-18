import type { SQLiteDatabase } from 'expo-sqlite';

import { ftsQuery, hasFts, likePattern, searchContacts, searchTerms, type ContactRow } from '@/contacts/db';
import type { Scope, SyncType } from '@/offline/types';
import type { Equipment } from '@/equipment/types';
import type { OnCallRole } from '@/oncall/types';
import type { Stowed, StowedItem, Vehicle } from '@/stowage/types';

import { roleNamer } from './indexing';

// The types the index holds. Members come from `searchContacts` instead.
export type ResultType = Exclude<SyncType, 'MEMBER'>;

// The part of a record's text that matched, with the matching words marked.
export type Excerpt = { text: string; match: boolean }[];

export type SearchResult = {
  type: ResultType;
  id: string;
  scope: Scope;
  title: string;
  // Null unless the text was part of what matched.
  excerpt: Excerpt | null;
  // The record as the API returned it, but with a role's people by their current names, and
  // equipment and stowed items as below.
  data: unknown;
};

// A stowed item, with the vehicle it's on and the ID of its own equipment record, if it has
// one that still exists.
export type StowedResult = StowedItem & { vehicle: Vehicle; trackedAs: string | null };

// Equipment, with where it's stowed if it's on a vehicle's list.
export type EquipmentResult = Equipment & { stowed: Stowed | null };

// One type's best matches, and how many there are altogether.
export type SearchGroup = { type: ResultType; results: SearchResult[]; total: number };

type Options = {
  // How many results to return of each type.
  limit: (type: ResultType) => number;
  // Units to leave out.
  hidden?: Scope[];
};

type Row = Omit<SearchResult, 'excerpt' | 'data'> & { excerpt: string; data: string };

// Around each match in `snippet()`. Control characters, so they can't be in the text.
const START = '\u0002';
const END = '\u0003';

function marked(snippet: string): Excerpt | null {
  if (!snippet.includes(START)) return null;
  return snippet
    .replace(/\s+/g, ' ')
    .split(START)
    .flatMap((part, i) => {
      if (i === 0) return [{ text: part, match: false }];
      const [match, rest = ''] = part.split(END);
      return [
        { text: match, match: true },
        { text: rest, match: false },
      ];
    })
    .filter((part) => part.text);
}

// How much of the text to show either side of the match, without FTS5.
const AROUND = 40;

// `marked` without FTS5: the first term that's in the text. Folding can change where a
// character is, so an accent only means a match isn't marked.
function excerptAround(body: string, terms: string[]): Excerpt | null {
  const text = body.replace(/\s+/g, ' ');
  for (const term of terms) {
    const at = text.toLowerCase().indexOf(term);
    if (at < 0) continue;
    const from = Math.max(0, at - AROUND);
    const to = at + term.length + AROUND;
    return [
      { text: (from > 0 ? '…' : '') + text.slice(from, at), match: false },
      { text: text.slice(at, at + term.length), match: true },
      { text: text.slice(at + term.length, to) + (to < text.length ? '…' : ''), match: false },
    ].filter((part) => part.text);
  }
  return null;
}

// Leaves out what's stowed on a vehicle that has been deleted: deleting one leaves its items.
const ON_A_VEHICLE = `(s.type <> 'STOWED_ITEM' OR EXISTS (
  SELECT 1 FROM offline_records i
  JOIN offline_records v ON v.type = 'EQUIPMENT' AND v.id = json_extract(i.data, '$.vehicleId')
  WHERE i.type = 'STOWED_ITEM' AND i.id = s.id))`;

async function equipmentNames(db: SQLiteDatabase, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.getAllAsync<{ id: string; name: string }>(
    `SELECT id, json_extract(data, '$.name') AS name FROM offline_records
     WHERE type = 'EQUIPMENT' AND id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function withVehicles(db: SQLiteDatabase, items: StowedItem[]): Promise<StowedResult[]> {
  const ids = new Set(items.flatMap((i) => [i.vehicleId, i.equipmentId ?? []].flat()));
  const names = await equipmentNames(db, [...ids]);
  return items.map((item) => ({
    ...item,
    vehicle: { id: item.vehicleId, name: names.get(item.vehicleId) ?? '' },
    trackedAs: item.equipmentId != null && names.has(item.equipmentId) ? item.equipmentId : null,
  }));
}

async function withStowed(db: SQLiteDatabase, equipment: Equipment[]): Promise<EquipmentResult[]> {
  if (!equipment.length) return [];
  const rows = await db.getAllAsync<{ data: string }>(
    `SELECT data FROM offline_records
     WHERE type = 'STOWED_ITEM' AND json_extract(data, '$.equipmentId') IN (${equipment.map(() => '?').join(', ')})`,
    equipment.map((e) => e.id),
  );
  const items = rows.map((r) => JSON.parse(r.data) as StowedItem);
  const names = await equipmentNames(db, [...new Set(items.map((i) => i.vehicleId))]);
  return equipment.map((e) => {
    const item = items.find((i) => i.equipmentId === e.id && names.has(i.vehicleId));
    return { ...e, stowed: item ? { item, vehicle: { id: item.vehicleId, name: names.get(item.vehicleId)! } } : null };
  });
}

// What in the offline copy has every word of `query`, each at the start of a word, by type:
// the best matches first, where the title counts most.
export async function searchRecords(
  db: SQLiteDatabase,
  query: string,
  { limit, hidden = [] }: Options,
): Promise<SearchGroup[]> {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const fts = await hasFts(db);

  let from = 'offline_search s';
  let where: string;
  let params: string[];
  if (fts) {
    from = 'offline_search_fts JOIN offline_search s ON s.rowid = offline_search_fts.rowid';
    where = 'offline_search_fts MATCH ?';
    params = [ftsQuery(terms)];
  } else {
    const all = "(s.title || ' ' || s.keywords || ' ' || s.body)";
    // As typed, or without its apostrophes for the squashed form ("o'connor" → "oconnor").
    where = terms.map(() => `(${all} LIKE ? ESCAPE '\\' OR ${all} LIKE ? ESCAPE '\\')`).join(' AND ');
    params = terms.flatMap((t) => [likePattern(t), likePattern(t.replace(/['’]/g, ''))]);
  }
  if (hidden.length) {
    where += ` AND s.scope NOT IN (${hidden.map(() => '?').join(', ')})`;
    params.push(...hidden);
  }

  where += ` AND ${ON_A_VEHICLE}`;

  const totals = await db.getAllAsync<{ type: ResultType; n: number }>(
    `SELECT s.type, COUNT(*) AS n FROM ${from} WHERE ${where} GROUP BY s.type`,
    params,
  );

  const excerpt = fts ? `snippet(offline_search_fts, 2, '${START}', '${END}', '…', 14)` : 's.body';
  const order = fts ? 'bm25(offline_search_fts, 10, 4, 1)' : "s.title LIKE ? ESCAPE '\\' DESC";
  const groups: SearchGroup[] = [];
  for (const { type, n } of totals) {
    const rows = await db.getAllAsync<Row>(
      `SELECT s.type, s.id, s.scope, s.title, ${excerpt} AS excerpt, r.data
       FROM ${from} JOIN offline_records r ON r.type = s.type AND r.id = s.id
       WHERE ${where} AND s.type = ?
       ORDER BY ${order}, s.title COLLATE NOCASE, s.id LIMIT ?`,
      [...params, type, ...(fts ? [] : [likePattern(terms[0])]), limit(type)],
    );
    let data: unknown[] = rows.map((r) => JSON.parse(r.data));
    if (type === 'ON_CALL_ROLE') data = (data as OnCallRole[]).map(await roleNamer(db));
    else if (type === 'STOWED_ITEM') data = await withVehicles(db, data as StowedItem[]);
    else if (type === 'EQUIPMENT') data = await withStowed(db, data as Equipment[]);
    groups.push({
      type,
      total: n,
      results: rows.map((r, i) => ({
        ...r,
        excerpt: fts ? marked(r.excerpt) : excerptAround(r.excerpt, terms),
        data: data[i],
      })),
    });
  }
  return groups;
}

// The members that match, by name. Contacts' own search takes a query with nothing to look
// for in it, such as "-", as everyone; here it's nobody.
export async function searchMembers(db: SQLiteDatabase, query: string, limit: number): Promise<ContactRow[]> {
  return searchTerms(query).length ? searchContacts(db, query, { limit }) : [];
}
