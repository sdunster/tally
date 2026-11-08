// Mirrors SESLogin's Agendas GraphQL types (`Meeting`, `TallyLocation.meetings`, …; its
// api/README.md "Agendas"). Timestamps are Unix seconds.

import type { OnCallPerson } from '@/oncall/types';

export type AgendasLocation = { id: string; name: string };

export type MeetingStatus = 'PLANNED' | 'IN_PROGRESS' | 'FINISHED';

// A topic on a meeting's agenda, as the meeting lists it (with its whole text, so a row can
// expand in place). The topic's own screen loads the whole `AgendaItem`.
export type AgendaItemSummary = {
  id: string;
  meetingId: string;
  // What the topic is about, and what was discussed or decided: one Markdown text, as in
  // Notes; empty when there is none.
  text: string;
  // Who will talk about it; null only if that member is gone from SESLogin.
  presenter: OnCallPerson | null;
  presenterId: string;
  // 1-based order on the agenda.
  position: number;
  // The name of the member who added it, and their ID.
  createdBy: string | null;
  createdById: string | null;
  createdAt: number;
  version: number;
};

export type AgendaItem = AgendaItemSummary & {
  locationId: string;
  updatedAt: number;
  updatedBy: string | null;
};

// The editable fields of a topic.
export type AgendaItemInput = {
  text: string;
  // Leave null on a new topic for the member adding it; on a change, null keeps the presenter.
  presenterId: string | null;
};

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
  create(locationId: string, input: MeetingInput): Promise<Meeting>;
  update(id: string, expectedVersion: number, input: MeetingInput): Promise<Meeting>;
  remove(id: string): Promise<void>;
  // Start (or reopen a finished meeting) and finish it. Nothing in the app calls these yet.
  start(id: string, expectedVersion: number): Promise<Meeting>;
  finish(id: string, expectedVersion: number): Promise<Meeting>;
  getItem(id: string): Promise<AgendaItem | null>;
  // A new topic goes last on the agenda.
  createItem(meetingId: string, input: AgendaItemInput): Promise<AgendaItem>;
  updateItem(id: string, expectedVersion: number, input: AgendaItemInput): Promise<AgendaItem>;
  removeItem(id: string): Promise<void>;
  // Sets the order: `itemIds` must be every one of the meeting's topics.
  reorderItems(meetingId: string, itemIds: string[]): Promise<void>;
};
