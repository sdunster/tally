/**
 * Words for the change history (`ChangeEvent` in the API): what kind of record, what
 * was done, which field, and its value. The API sends stored names (`task`,
 * `due_date`) and values as JSON text; these turn them into what a member reads.
 */

/** The kinds of record, singular, as they read in a sentence. */
const TYPE_NOUNS: Record<string, string> = {
  task: "task",
  task_list: "task list",
  note: "note",
  note_folder: "note folder",
  document: "document",
  document_folder: "document folder",
  map_pin: "map pin",
  map_layer: "map layer",
  calendar: "calendar",
  calendar_event: "calendar event",
  meeting: "meeting",
  agenda_item: "agenda item",
  checklist: "checklist",
  equipment: "equipment",
  equipment_reservation: "reservation",
  on_call_role: "on-call role",
  shared_contact: "contact",
  stowed_item: "stowed item",
  photo: "photo",
  member: "member",
};

export function typeNoun(entityType: string): string {
  return TYPE_NOUNS[entityType] ?? entityType.replaceAll("_", " ");
}

/** The filter choices: a heading and the kinds of record it covers. */
export const TYPE_FILTERS: { key: string; label: string; types: string[] }[] = [
  { key: "tasks", label: "Tasks", types: ["task", "task_list"] },
  { key: "notes", label: "Notes", types: ["note", "note_folder"] },
  {
    key: "documents",
    label: "Documents",
    types: ["document", "document_folder"],
  },
  { key: "map", label: "Map", types: ["map_pin", "map_layer"] },
  { key: "equipment", label: "Equipment", types: ["equipment"] },
  {
    key: "reservations",
    label: "Reservations",
    types: ["equipment_reservation"],
  },
  { key: "calendar", label: "Calendar", types: ["calendar", "calendar_event"] },
  { key: "meetings", label: "Meetings", types: ["meeting", "agenda_item"] },
  { key: "checklists", label: "Checklists", types: ["checklist"] },
  { key: "oncall", label: "On call", types: ["on_call_role"] },
  { key: "contacts", label: "Contacts", types: ["shared_contact"] },
  { key: "photos", label: "Photos", types: ["photo"] },
  { key: "members", label: "Members", types: ["member"] },
];

const FIELD_LABELS: Record<string, string> = {
  mobile: "mobile number",
  title: "title",
  name: "name",
  text: "text",
  description: "description",
  content: "text",
  note: "note",
  address: "address",
  due_date: "due date",
  show_date: "show date",
  list_id: "list",
  folder_id: "folder",
  layer_id: "layer",
  calendar_id: "calendar",
  pin_type: "pin type",
  latitude: "location",
  longitude: "location",
  recurrence_every: "repeat",
  recurrence_unit: "repeat",
  repeat: "repeat",
  repeat_until: "repeat until",
  assignee_ids: "assignees",
  assignee_contact_ids: "assignees",
  assignee_texts: "assignees",
  reserved_for_person_ids: "reserved for",
  reserved_for_contact_ids: "reserved for",
  reserved_for_texts: "reserved for",
  reserved_for_text: "reserved for",
  primary_person_id: "primary",
  primary_contact_id: "primary",
  primary_text: "primary",
  secondary_person_ids: "secondary",
  secondary_contact_ids: "secondary",
  secondary_texts: "secondary",
  presenter_id: "presenter",
  presenter_contact_id: "presenter",
  presenter_text: "presenter",
  photo_asset_ids: "photos",
  note_ids: "linked notes",
  task_ids: "linked tasks",
  equipment_ids: "equipment",
  on_call_role_ids: "linked on-call roles",
  calendar_event_ids: "linked events",
  reservation_ids: "linked reservations",
  document_ids: "linked documents",
  asset_id: "file",
  equipment_type: "type",
  places: "where it’s stowed",
  vehicle_id: "vehicle",
  equipment_id: "equipment record",
  status: "status",
  items: "items",
  position: "order",
  starts_at: "planned start",
  started_at: "start time",
  finished_at: "finish time",
  start_time: "start",
  end_time: "end",
  start_date: "start date",
  end_date: "end date",
  color: "colour",
  phone: "phone",
  phone_can_sms: "takes texts",
  email: "email",
};

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field.replaceAll("_", " ");
}

/** Sentence case: "Due date", not "Due Date". */
export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The distinct field labels of a change, in order: `latitude` and `longitude` read
 * as one "location". */
export function changedFieldLabels(fields: readonly string[]): string[] {
  return [...new Set(fields.map(fieldLabel))];
}

const STATUS_LABELS: Record<string, string> = {
  in_service: "In service",
  has_issue: "Has an issue",
  out_of_service: "Out of service",
  missing: "Missing",
  borrowed: "Borrowed",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll("_", " ");
}

/** "a list of IDs" fields shown as a count rather than IDs. */
const COUNTED: Record<string, [string, string]> = {
  photo_asset_ids: ["photo", "photos"],
  note_ids: ["note", "notes"],
  task_ids: ["task", "tasks"],
  equipment_ids: ["item", "items"],
  on_call_role_ids: ["role", "roles"],
  calendar_event_ids: ["event", "events"],
  reservation_ids: ["reservation", "reservations"],
  document_ids: ["document", "documents"],
  assignee_contact_ids: ["contact", "contacts"],
  reserved_for_contact_ids: ["contact", "contacts"],
  secondary_contact_ids: ["contact", "contacts"],
};

const PERSON_FIELDS = new Set([
  "assignee_ids",
  "reserved_for_person_ids",
  "secondary_person_ids",
  "primary_person_id",
  "presenter_id",
]);

/** Fields holding the ID of another of the unit's records; the API names them in
 * `references`, and one it can't name has since been deleted. */
const REFERENCE_FIELDS = new Set([
  "list_id",
  "folder_id",
  "layer_id",
  "calendar_id",
  "vehicle_id",
  "equipment_id",
]);

/** Fields holding one shared contact's ID, which the API doesn't name. */
const CONTACT_FIELDS = new Set(["primary_contact_id", "presenter_contact_id"]);

const dateFormat = new Intl.DateTimeFormat("en-AU", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("en-AU", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatDateTime(unixSeconds: number): string {
  return dateTimeFormat.format(new Date(unixSeconds * 1000));
}

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return dateFormat.format(new Date(y, m - 1, d));
}

/**
 * A value as text. `json` is the API's JSON text (null: not set). `people` maps the
 * IDs of the people and records a change names (`people` and `references` in the API)
 * to their names.
 */
export function formatValue(
  field: string,
  json: string | null | undefined,
  people: ReadonlyMap<string, string | null>,
): string {
  if (json == null) return "—";
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return json;
  }
  if (value === null || value === "") return "—";
  if (value === "[redacted]") return "(hidden)";
  const person = (id: unknown) =>
    typeof id === "string" ? (people.get(id) ?? "a former member") : "";

  if (PERSON_FIELDS.has(field)) {
    const ids = Array.isArray(value) ? value : [value];
    return ids.map(person).join(", ") || "—";
  }
  if (field in COUNTED && Array.isArray(value)) {
    const [one, many] = COUNTED[field];
    return `${value.length} ${value.length === 1 ? one : many}`;
  }
  if (CONTACT_FIELDS.has(field)) return "a contact";
  // A document's, whose file name is a change of its own.
  if (field === "asset_id") return "a PDF";
  if (REFERENCE_FIELDS.has(field)) {
    return typeof value === "string"
      ? (people.get(value) ?? "one since deleted")
      : "—";
  }
  if (field === "places" && Array.isArray(value)) {
    return (
      (value as { locker?: string; shelf?: string; quantity?: number }[])
        .map(({ locker, shelf, quantity }) =>
          [
            locker ?? "No locker",
            shelf && `(${shelf})`,
            quantity != null && `×${quantity}`,
          ]
            .filter(Boolean)
            .join(" "),
        )
        .join(", ") || "—"
    );
  }
  if (field === "status" && typeof value === "string")
    return statusLabel(value);
  if (field === "role" && typeof value === "string") return roleLabel(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (
    typeof value === "number" &&
    (field.endsWith("_at") || field.endsWith("_time") || field === "last_end")
  ) {
    return formatDateTime(value);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDate(value);
  }
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === "string" ? v : String(v))).join(", ");
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Whether a value is long text, shown in a block of its own. */
export function isLongText(json: string | null | undefined): boolean {
  if (json == null) return false;
  try {
    const value: unknown = JSON.parse(json);
    return (
      typeof value === "string" && (value.length > 80 || value.includes("\n"))
    );
  } catch {
    return false;
  }
}

/** How someone was connected, as a phrase; null when it isn't worth saying. */
export function viaPhrase(via: string | null | undefined): string | null {
  switch (via) {
    case "tally-web":
      return "on the web";
    case "tally-app":
      return "in the app";
    case "mcp":
      return "through a connected app";
    default:
      return null;
  }
}

export interface EventSummary {
  action: string;
  entityType: string;
  changes: readonly {
    field: string;
    before?: string | null;
    after?: string | null;
  }[];
}

/**
 * What was done, as the words between the actor and the record: "completed the task",
 * "changed the due date and title of the task".
 */
export function verbPhrase(e: EventSummary): string {
  const noun = typeNoun(e.entityType);
  switch (e.action) {
    case "created":
      return e.entityType === "photo" ? "posted a photo" : `added the ${noun}`;
    case "deleted":
      return `deleted the ${noun}`;
    case "restored":
      return `restored the ${noun}`;
    case "completed":
      return `completed the ${noun}`;
    case "started":
      return `started the ${noun}`;
    case "finished":
      return `finished the ${noun}`;
    case "checked":
      return `checked the ${noun}`;
    case "hidden":
      return `hid a ${noun}`;
    case "status_changed": {
      const status = e.changes.find((c) => c.field === "status");
      const to = status?.after
        ? statusLabel(String(JSON.parse(status.after)))
        : null;
      return to
        ? `marked the ${noun} ${to.toLowerCase()}`
        : `changed the ${noun}'s status`;
    }
    case "updated": {
      const fields = changedFieldLabels(e.changes.map((c) => c.field));
      if (fields.length === 0) return `updated the ${noun}`;
      if (fields.length > 3)
        return `changed ${fields.length} things about the ${noun}`;
      return `changed the ${joinAnd(fields)} of the ${noun}`;
    }
    default:
      return `${e.action.replaceAll("_", " ")} the ${noun}`;
  }
}

export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** A unit role as stored (`ADMIN`, `MEMBER`), as it reads. */
export function roleLabel(role: string): string {
  if (role === "ADMIN") return "Admin";
  if (role === "MEMBER") return "Member";
  return role;
}

/**
 * How a `member` event reads, around the member's name: "Alex added Sam", "Sam joined
 * the unit", "Alex made Sam an Admin", "Sam updated their details". `self` is whether
 * the member made the change themselves, when they aren't named again. `name` is empty
 * once the member has deleted their account.
 */
export function memberSentence(
  e: EventSummary,
  self: boolean,
  name: string,
): { verb: string; subject: string; after: string } {
  const subject = self ? "" : name || "a former member";
  const role = e.changes.find((c) => c.field === "role");
  const to = role?.after ? roleLabel(parseString(role.after)) : "";
  const article = to === "Admin" ? "an" : "a";
  switch (e.action) {
    case "joined":
      return self
        ? { verb: "joined the unit", subject, after: "" }
        : { verb: "added", subject, after: "" };
    case "removed":
      return self
        ? { verb: "left the unit", subject, after: "" }
        : { verb: "removed", subject, after: "" };
    case "role_changed":
      return {
        verb: self ? "made themselves" : "made",
        subject,
        after: to ? ` ${article} ${to}` : "",
      };
    case "updated":
      return self
        ? { verb: "updated their details", subject, after: "" }
        : { verb: "updated the details of", subject, after: "" };
    default:
      return { verb: verbPhrase(e), subject, after: "" };
  }
}

/** A JSON string value, or the text itself when it isn't one. */
function parseString(json: string): string {
  try {
    return String(JSON.parse(json));
  } catch {
    return json;
  }
}
