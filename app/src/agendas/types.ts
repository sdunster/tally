// Mirrors the API's Agendas GraphQL types (`Meeting`, `TallyLocation.meetings`, …). Timestamps are Unix seconds.

import type { LinkedDocument } from '@/linkeddocuments/types';
import type { LinkedNote } from '@/linkednotes/types';
import type { EquipmentStatus } from '@/equipment/types';
import type { OnCallPerson } from '@/oncall/types';
import type { Asset } from '@/uploads/types';

export type AgendasLocation = { id: string; name: string };

export type MeetingStatus = 'PLANNED' | 'IN_PROGRESS' | 'FINISHED';

// What a topic links to, by ID, in the order shown: tasks, equipment, on-call roles, photos
// (asset IDs), notes and documents of the meeting's unit, at most 10 of each (notes and
// documents together). The API lets an ID stay
// after what it names is deleted, so these can name more than the topic's objects list.
export type LinkIds = {
  taskIds: string[];
  equipmentIds: string[];
  onCallRoleIds: string[];
  photoAssetIds: string[];
  noteIds: string[];
  documentIds: string[];
};

// A topic on a meeting's agenda, as the meeting lists it (with its whole text, so a row can
// expand in place). The topic's own screen loads the whole `AgendaItem`.
export type AgendaItemSummary = LinkIds & {
  id: string;
  meetingId: string;
  // What the topic is about, and what was discussed or decided: one Markdown text, as in
  // Notes; empty when there is none.
  text: string;
  // Who will talk about it: a member, a unit contact or free text; null only if that member
  // or contact is gone from the API.
  presenter: OnCallPerson | null;
  // The presenter's person ID when they're a member, even if deleted since; else null.
  presenterId: string | null;
  // 1-based order on the agenda.
  position: number;
  // The name of the member who added it, and their ID.
  createdBy: string | null;
  createdById: string | null;
  createdAt: number;
  version: number;
};

// What the topic's linked items show: only what the topic's Linked section needs. Ones
// deleted since they were linked are left out (their IDs stay in the `LinkIds`).
export type LinkedTask = {
  id: string;
  title: string;
  open: boolean;
  // A Sydney-local day, `YYYY-MM-DD`.
  dueDate: string | null;
  assignees: OnCallPerson[];
};
export type LinkedEquipment = { id: string; name: string; status: EquipmentStatus };
export type LinkedRole = { id: string; name: string; primary: OnCallPerson | null };

export type AgendaItem = AgendaItemSummary & {
  locationId: string;
  updatedAt: number;
  updatedBy: string | null;
  tasks: LinkedTask[];
  equipment: LinkedEquipment[];
  onCallRoles: LinkedRole[];
  photos: Asset[];
  notes: LinkedNote[];
  documents: LinkedDocument[];
};

// The editable fields of a topic.
export type AgendaItemInput = Partial<LinkIds> & {
  text: string;
  // Leave null on a new topic for the member adding it; on a change, null keeps the presenter.
  presenter: OnCallPerson | null;
};

// Some fields of a topic to change, the rest left as they are: what writing in the running
// meeting and linking from it send.
export type AgendaItemPatch = Partial<AgendaItemInput>;

export type Meeting = {
  id: string;
  locationId: string;
  title: string;
  // Plain text (where, what for); empty when there is none.
  description: string;
  // The scheduled start.
  startsAt: number;
  // Set when the meeting is started and finished; null until then.
  startedAt: number | null;
  finishedAt: number | null;
  status: MeetingStatus;
  // The agenda, in position order.
  items: AgendaItemSummary[];
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
};

// A meeting with its minutes (Markdown), as the minutes screen reads it. `locationId` and `startsAt` are for saving
// the minutes as a note at the meeting's unit, titled by its date.
export type MeetingMinutes = {
  id: string;
  locationId: string;
  title: string;
  startsAt: number;
  status: MeetingStatus;
  minutes: string;
};

export type MeetingInput = {
  title: string;
  description: string;
  startsAt: number;
};

export type MeetingsApi = {
  // A unit's meetings starting in [startsAfter, startsBefore), either bound optional, by
  // start: oldest first, or newest first.
  list(
    locationId: string,
    options: { startsAfter?: number; startsBefore?: number; newestFirst?: boolean; limit?: number },
  ): Promise<Meeting[]>;
  get(id: string): Promise<Meeting | null>;
  // The meeting's minutes as Markdown, or null if it's gone. Fetched only for the minutes screen: the API
  // resolves every link to write them.
  minutes(id: string): Promise<MeetingMinutes | null>;
  create(locationId: string, input: MeetingInput): Promise<Meeting>;
  update(id: string, expectedVersion: number, input: MeetingInput): Promise<Meeting>;
  remove(id: string): Promise<void>;
  // Start (or reopen a finished meeting) and finish it.
  start(id: string, expectedVersion: number): Promise<Meeting>;
  finish(id: string, expectedVersion: number): Promise<Meeting>;
  getItem(id: string): Promise<AgendaItem | null>;
  // A new topic goes last on the agenda.
  // Link lists left out mean none; on a change they mean unchanged, and a list replaces.
  createItem(meetingId: string, input: AgendaItemInput): Promise<AgendaItem>;
  updateItem(id: string, expectedVersion: number, input: AgendaItemInput): Promise<AgendaItem>;
  // Changes only the fields given: the text, links, … The text (Markdown, at most 20000
  // characters) replaces the old; an empty string clears it (if the topic keeps a link).
  patchItem(id: string, expectedVersion: number, patch: AgendaItemPatch): Promise<AgendaItem>;
  removeItem(id: string): Promise<void>;
  // Sets the order: `itemIds` must be every one of the meeting's topics.
  reorderItems(meetingId: string, itemIds: string[]): Promise<void>;
};
