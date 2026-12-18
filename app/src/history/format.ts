// Words for a record's history: what was done, which field, and its value. The API sends
// stored names (`due_date`) and values as JSON text; these turn them into what a member
// reads. The web's audit log (web/src/app/audit/format.ts) words the same events; keep the
// two in step.

import { formatBytes } from '@/documents/format';

import type { ChangeEvent, FieldChange } from './types';

const TZ = 'Australia/Sydney';

// The kinds of record, as they read in a sentence.
const TYPE_NOUNS: Record<string, string> = {
  task: 'task',
  note: 'note',
  document: 'document',
  document_folder: 'folder',
  map_pin: 'pin',
  equipment: 'equipment',
  equipment_reservation: 'reservation',
  calendar_event: 'event',
  meeting: 'meeting',
  agenda_item: 'topic',
  checklist: 'checklist',
  on_call_role: 'role',
  shared_contact: 'contact',
  stowed_item: 'stowed item',
};

export function typeNoun(entityType: string): string {
  return TYPE_NOUNS[entityType] ?? entityType.replaceAll('_', ' ');
}

const FIELD_LABELS: Record<string, string> = {
  content: 'text',
  due_date: 'due date',
  show_date: 'show date',
  list_id: 'list',
  folder_id: 'folder',
  layer_id: 'layer',
  calendar_id: 'calendar',
  pin_type: 'pin type',
  latitude: 'location',
  longitude: 'location',
  recurrence_every: 'repeat',
  recurrence_unit: 'repeat',
  repeat_until: 'repeat until',
  assignee_ids: 'assignees',
  assignee_contact_ids: 'assignees',
  assignee_texts: 'assignees',
  reserved_for_person_ids: 'reserved for',
  reserved_for_contact_ids: 'reserved for',
  reserved_for_texts: 'reserved for',
  reserved_for_text: 'reserved for',
  primary_person_id: 'primary',
  primary_contact_id: 'primary',
  primary_text: 'primary',
  secondary_person_ids: 'secondary',
  secondary_contact_ids: 'secondary',
  secondary_texts: 'secondary',
  presenter_id: 'presenter',
  presenter_contact_id: 'presenter',
  presenter_text: 'presenter',
  photo_asset_ids: 'photos',
  note_ids: 'linked notes',
  document_ids: 'linked documents',
  asset_id: 'file',
  file_name: 'file name',
  byte_size: 'file size',
  task_ids: 'linked tasks',
  equipment_ids: 'equipment',
  on_call_role_ids: 'linked on-call roles',
  calendar_event_ids: 'linked events',
  reservation_ids: 'linked reservations',
  equipment_type: 'type',
  places: 'where it’s stowed',
  vehicle_id: 'vehicle',
  equipment_id: 'equipment record',
  position: 'order',
  starts_at: 'planned start',
  started_at: 'start time',
  finished_at: 'finish time',
  start_time: 'start',
  end_time: 'end',
  start_date: 'start date',
  end_date: 'end date',
  color: 'colour',
  phone_can_sms: 'takes texts',
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field.replaceAll('_', ' ');
}

// Sentence case: "Due date", not "Due Date".
export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The distinct field labels of a change, in order: `latitude` and `longitude` read as one
// "location".
export function changedFieldLabels(fields: readonly string[]): string[] {
  return [...new Set(fields.map(fieldLabel))];
}

const STATUS_LABELS: Record<string, string> = {
  in_service: 'In service',
  has_issue: 'Has an issue',
  out_of_service: 'Out of service',
  missing: 'Missing',
  borrowed: 'Borrowed',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll('_', ' ');
}

// Lists of IDs shown as a count rather than names.
const COUNTED: Record<string, [string, string]> = {
  photo_asset_ids: ['photo', 'photos'],
  note_ids: ['note', 'notes'],
  document_ids: ['document', 'documents'],
  task_ids: ['task', 'tasks'],
  equipment_ids: ['item', 'items'],
  on_call_role_ids: ['role', 'roles'],
  calendar_event_ids: ['event', 'events'],
  reservation_ids: ['reservation', 'reservations'],
  assignee_contact_ids: ['contact', 'contacts'],
  reserved_for_contact_ids: ['contact', 'contacts'],
  secondary_contact_ids: ['contact', 'contacts'],
};

const PERSON_FIELDS = new Set([
  'assignee_ids',
  'reserved_for_person_ids',
  'secondary_person_ids',
  'primary_person_id',
  'presenter_id',
]);

// Fields holding the ID of another of the unit's records; the API names them in
// `references`, and one it can't name has since been deleted.
const REFERENCE_FIELDS = new Set(['list_id', 'folder_id', 'layer_id', 'calendar_id', 'vehicle_id', 'equipment_id']);

// Fields holding one shared contact's ID, which the API doesn't name.
const CONTACT_FIELDS = new Set(['primary_contact_id', 'presenter_contact_id']);

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  // Noon UTC is the same day in Sydney.
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// A moment's date and time, e.g. "Mon, 3 Nov 2025, 2:05 pm".
export function formatDateTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString('en-AU', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// A moment's time of day, e.g. "2:05 pm".
export function formatTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleTimeString('en-AU', {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
  });
}

// A moment's day, as a heading: "Thursday 3 December 2026".
export function formatDay(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-AU', {
    timeZone: TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

// A value as text. `json` is the API's JSON text (null: not set). `names` maps the IDs of
// the people and records a change names (`people` and `references`) to their names.
export function formatValue(
  field: string,
  json: string | null | undefined,
  names: ReadonlyMap<string, string | null>,
): string {
  if (json == null) return '—';
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return json;
  }
  if (value === null || value === '') return '—';
  if (value === '[redacted]') return '(hidden)';
  const person = (id: unknown) => (typeof id === 'string' ? (names.get(id) ?? 'a former member') : '');

  if (PERSON_FIELDS.has(field)) {
    const ids = Array.isArray(value) ? value : [value];
    return ids.map(person).join(', ') || '—';
  }
  if (field in COUNTED && Array.isArray(value)) {
    const [one, many] = COUNTED[field];
    return `${value.length} ${value.length === 1 ? one : many}`;
  }
  if (CONTACT_FIELDS.has(field)) return 'a contact';
  if (REFERENCE_FIELDS.has(field)) {
    return typeof value === 'string' ? (names.get(value) ?? 'one since deleted') : '—';
  }
  if (field === 'status' && typeof value === 'string') return statusLabel(value);
  // A document's file is named by `file_name`; its asset ID means nothing to a member.
  if (field === 'places' && Array.isArray(value)) {
    return (
      (value as { locker?: string; shelf?: string; quantity?: number }[])
        .map(({ locker, shelf, quantity }) =>
          [locker ?? 'No locker', shelf && `(${shelf})`, quantity != null && `×${quantity}`].filter(Boolean).join(' '),
        )
        .join(', ') || '—'
    );
  }
  if (field === 'asset_id') return 'a PDF';
  if (field === 'byte_size' && typeof value === 'number') return formatBytes(value);
  if (field === 'kind' && typeof value === 'string') return value === 'pdf' ? 'PDF' : 'Note';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number' && (field.endsWith('_at') || field.endsWith('_time') || field === 'last_end')) {
    return formatDateTime(value);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'string' ? v : String(v))).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// Whether a value is long text, shown in a block of its own.
export function isLongText(json: string | null | undefined): boolean {
  if (json == null) return false;
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === 'string' && (value.length > 80 || value.includes('\n'));
  } catch {
    return false;
  }
}

// How someone was connected, as a phrase; null when it isn't worth saying.
export function viaPhrase(via: string | null | undefined): string | null {
  switch (via) {
    case 'tally-web':
      return 'on the web';
    case 'tally-app':
      return 'in the app';
    case 'mcp':
      return 'through a connected app';
    default:
      return null;
  }
}

// Who made the change.
export function actorLabel(e: Pick<ChangeEvent, 'isSystem' | 'actorName'>): string {
  return e.isSystem ? 'Tally' : (e.actorName ?? 'A former member');
}

export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// What was done to the record whose history is showing, as the words after who did it:
// "added the task", "changed the due date and title", "marked it has an issue".
export function recordPhrase(e: Pick<ChangeEvent, 'action' | 'entityType' | 'changes'>): string {
  const noun = typeNoun(e.entityType);
  switch (e.action) {
    case 'created':
      return `added the ${noun}`;
    case 'deleted':
      return `deleted the ${noun}`;
    case 'restored':
      return `restored the ${noun}`;
    case 'completed':
      return `completed the ${noun}`;
    case 'started':
      return `started the ${noun}`;
    case 'finished':
      return `finished the ${noun}`;
    case 'checked':
      return 'checked it';
    case 'hidden':
      return `hid the ${noun}`;
    case 'status_changed': {
      const status = e.changes.find((c) => c.field === 'status');
      let to: string | null = null;
      try {
        to = status?.after ? statusLabel(String(JSON.parse(status.after))) : null;
      } catch {
        to = null;
      }
      return to ? `marked it ${to.toLowerCase()}` : 'changed its status';
    }
    case 'updated': {
      const fields = changedFieldLabels(e.changes.map((c) => c.field));
      if (fields.length === 0) return `updated the ${noun}`;
      if (fields.length > 3) return `changed ${fields.length} things`;
      return `changed the ${joinAnd(fields)}`;
    }
    default:
      return `${e.action.replaceAll('_', ' ')} the ${noun}`;
  }
}

// The changes to list, with a location's two fields as one row (its latitude's).
export function shownChanges(changes: readonly FieldChange[]): FieldChange[] {
  return changes.filter((c) => c.field !== 'longitude');
}

// A row's value, as text: a location reads "lat, lng".
export function shownValue(
  change: FieldChange,
  side: 'before' | 'after',
  changes: readonly FieldChange[],
  names: ReadonlyMap<string, string | null>,
): string {
  const json = change[side];
  if (change.field !== 'latitude') return formatValue(change.field, json, names);
  if (json == null) return '—';
  const lng = changes.find((c) => c.field === 'longitude')?.[side];
  return `${formatValue('latitude', json, names)}, ${formatValue('longitude', lng, names)}`;
}

// The names a change's IDs stand for.
export function namesOf(e: Pick<ChangeEvent, 'people' | 'references'>): Map<string, string | null> {
  return new Map([...e.people, ...e.references].map((p) => [p.id, p.name]));
}

// Events newest first, under a heading for each day.
export function groupByDay(events: readonly ChangeEvent[]): { day: string; events: ChangeEvent[] }[] {
  const days: { day: string; events: ChangeEvent[] }[] = [];
  for (const e of [...events].sort((a, b) => b.at - a.at)) {
    const day = formatDay(e.at);
    const last = days[days.length - 1];
    if (last?.day === day) last.events.push(e);
    else days.push({ day, events: [e] });
  }
  return days;
}
