// Mirrors SESLogin's Agendas GraphQL types (`Meeting`, `TallyLocation.meetings`, …; its
// api/README.md "Agendas"). Timestamps are Unix seconds.

export type AgendasLocation = { id: string; name: string };

export type MeetingStatus = 'PLANNED' | 'IN_PROGRESS' | 'FINISHED';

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
};
