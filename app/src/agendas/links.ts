import { statusLabel } from '@/equipment/types';
import { personName } from '@/oncall/types';
import { formatDay } from '@/tasks/dates';
import type { Asset } from '@/uploads/types';

import { MAX_TITLE } from './logic';
import type { AgendaItem, LinkIds } from './types';

// What a topic can link to: the API allows at most 10 of each, each once; notes and
// documents share their 10.
export const MAX_LINKS = 10;

export type LinkKind = 'task' | 'photo' | 'equipment' | 'role' | 'note' | 'document';

// In the order the Linked section lists them and the Link… sheet offers them.
export const LINK_KINDS: { kind: LinkKind; label: string; field: keyof LinkIds }[] = [
  { kind: 'task', label: 'Task', field: 'taskIds' },
  { kind: 'photo', label: 'Photo', field: 'photoAssetIds' },
  { kind: 'equipment', label: 'Equipment', field: 'equipmentIds' },
  { kind: 'role', label: 'On-call role', field: 'onCallRoleIds' },
  { kind: 'note', label: 'Note', field: 'noteIds' },
  { kind: 'document', label: 'Document', field: 'documentIds' },
];

export const linkField = (kind: LinkKind): keyof LinkIds => LINK_KINDS.find((k) => k.kind === kind)!.field;

export function emptyLinkIds(): LinkIds {
  return { taskIds: [], equipmentIds: [], onCallRoleIds: [], photoAssetIds: [], noteIds: [], documentIds: [] };
}

// Just the link lists of a topic (or of anything that carries them).
export function linkIdsOf(item: LinkIds): LinkIds {
  return {
    taskIds: [...item.taskIds],
    equipmentIds: [...item.equipmentIds],
    onCallRoleIds: [...item.onCallRoleIds],
    photoAssetIds: [...item.photoAssetIds],
    noteIds: [...item.noteIds],
    documentIds: [...item.documentIds],
  };
}

// A title for a topic made from a linked item: the item's name on one line, as long as a
// title may be, or the kind's name when it has none ("Photo" for every photo).
export function titleFromItem(kind: LinkKind, name?: string | null): string {
  const fallback = LINK_KINDS.find((k) => k.kind === kind)!.label;
  const oneLine = (kind === 'photo' ? '' : (name ?? '')).replace(/\s+/g, ' ').trim();
  return oneLine.slice(0, MAX_TITLE).trim() || fallback;
}

// One linked item as the editor and the Linked section show it.
export type LinkRow = {
  kind: LinkKind;
  id: string;
  title: string;
  // A second line ("Bob Brown · due Fri 21 Nov"); null for none.
  detail: string | null;
  // The photo itself, for a photo.
  asset: Asset | null;
};

export const rowKey = (kind: LinkKind, id: string) => `${kind}:${id}`;

export function taskRow(task: AgendaItem['tasks'][number], today?: string): LinkRow {
  const who = task.assignees.map((p) => personName(p) || 'A member').join(', ');
  const when = !task.open ? 'done' : task.dueDate ? `due ${formatDay(task.dueDate, today)}` : null;
  return {
    kind: 'task',
    id: task.id,
    title: task.title,
    detail: [who, when].filter(Boolean).join(' · ') || null,
    asset: null,
  };
}

export const equipmentRow = (e: AgendaItem['equipment'][number]): LinkRow => ({
  kind: 'equipment',
  id: e.id,
  title: e.name,
  detail: statusLabel(e.status),
  asset: null,
});

export const roleRow = (r: AgendaItem['onCallRoles'][number]): LinkRow => ({
  kind: 'role',
  id: r.id,
  title: r.name,
  detail: r.primary ? personName(r.primary) || 'A member' : 'Nobody on call',
  asset: null,
});

export const noteRow = (n: { id: string; title: string }): LinkRow => ({
  kind: 'note',
  id: n.id,
  title: n.title,
  detail: null,
  asset: null,
});

export const documentRow = (d: { id: string; title: string; kind: 'NOTE' | 'PDF' }): LinkRow => ({
  kind: 'document',
  id: d.id,
  title: d.title,
  detail: d.kind === 'PDF' ? 'PDF' : null,
  asset: null,
});

export const photoRow = (asset: Asset): LinkRow => ({
  kind: 'photo',
  id: asset.id,
  title: 'Photo',
  detail: null,
  asset,
});

// The links being edited: every ID the topic stores, plus how to show the ones that still
// exist. An ID with no row names something deleted since: it stays (and is saved back) but
// isn't shown.
export type LinkState = { ids: LinkIds; rows: Record<string, LinkRow> };

export function linkState(
  item: LinkIds & Pick<AgendaItem, 'tasks' | 'equipment' | 'onCallRoles' | 'photos' | 'notes' | 'documents'>,
): LinkState {
  const rows: Record<string, LinkRow> = {};
  const all = [
    ...item.tasks.map((t) => taskRow(t)),
    ...item.equipment.map(equipmentRow),
    ...item.onCallRoles.map(roleRow),
    ...item.photos.map(photoRow),
    ...item.notes.map(noteRow),
    ...item.documents.map(documentRow),
  ];
  for (const row of all) rows[rowKey(row.kind, row.id)] = row;
  return { ids: linkIdsOf(item), rows };
}

// The rows to show, grouped by kind in the sheet's order, each kind in its stored order.
export function shownRows(state: LinkState): LinkRow[] {
  return LINK_KINDS.flatMap(({ kind, field }) =>
    state.ids[field].flatMap((id) => {
      const row = state.rows[rowKey(kind, id)];
      return row ? [row] : [];
    }),
  );
}

// How many more of `kind` may be linked. Links to deleted items count: the API counts them.
export function remainingFor(state: LinkState, kind: LinkKind): number {
  return Math.max(0, MAX_LINKS - countFor(state.ids, kind));
}

// How many links count towards `kind`'s limit: notes and documents count together.
function countFor(ids: LinkIds, kind: LinkKind): number {
  return kind === 'note' || kind === 'document'
    ? ids.noteIds.length + ids.documentIds.length
    : ids[linkField(kind)].length;
}

// The IDs of `kind` linked already, deleted items' included.
export const linkedIds = (state: LinkState, kind: LinkKind): string[] => state.ids[linkField(kind)];

// Adds rows of one kind that aren't linked yet, each once, up to the limit.
export function withRows(state: LinkState, add: LinkRow[]): LinkState {
  let next = state;
  for (const row of add) {
    const field = linkField(row.kind);
    if (next.ids[field].includes(row.id) || countFor(next.ids, row.kind) >= MAX_LINKS) continue;
    next = {
      ids: { ...next.ids, [field]: [...next.ids[field], row.id] },
      rows: { ...next.rows, [rowKey(row.kind, row.id)]: row },
    };
  }
  return next;
}

export function withoutRow(state: LinkState, kind: LinkKind, id: string): LinkState {
  const field = linkField(kind);
  const { [rowKey(kind, id)]: _gone, ...rows } = state.rows;
  return { ids: { ...state.ids, [field]: state.ids[field].filter((i) => i !== id) }, rows };
}

// What to send with a save: only the lists that differ from what the topic had, so one nobody
// touched stays as it is (deleted items' IDs included).
export function changedLinks(state: LinkState, saved: LinkIds): Partial<LinkIds> {
  const out: Partial<LinkIds> = {};
  for (const { field } of LINK_KINDS) {
    const now = state.ids[field];
    const was = saved[field];
    if (now.length !== was.length || now.some((id, i) => id !== was[i])) out[field] = now;
  }
  return out;
}

export const linkCount = (item: LinkIds): number =>
  LINK_KINDS.reduce((total, { field }) => total + item[field].length, 0);

// "1 task · 2 photos": what a topic links, for the agenda's rows; null for none. Counts the
// IDs, so an item deleted since is still counted until the topic is next saved.
export function linkSummary(item: LinkIds): string | null {
  const part = (count: number, one: string, many: string) =>
    count === 0 ? null : `${count} ${count === 1 ? one : many}`;
  const text = [
    part(item.taskIds.length, 'task', 'tasks'),
    part(item.equipmentIds.length, 'equipment', 'equipment'),
    part(item.onCallRoleIds.length, 'on-call role', 'on-call roles'),
    part(item.photoAssetIds.length, 'photo', 'photos'),
    part(item.noteIds.length, 'note', 'notes'),
    part(item.documentIds.length, 'document', 'documents'),
  ]
    .filter(Boolean)
    .join(' · ');
  return text || null;
}
