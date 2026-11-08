import { GraphQLRequestError } from '@/api/graphql';
import type { Meeting, MeetingInput, MeetingsApi } from '@/agendas/types';

// An in-memory stand-in for SESLogin's Agendas API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the server's rules (see SESLogin's api/README.md "Agendas"), so the screens can
// be tried without one. State lasts until the app reloads.

const ME = 'alex.morgan@example.com';

let nextId = 1;
const newId = () => `mock-meeting-${nextId++}`;

const rows: Meeting[] = [];
const delay = () => new Promise((r) => setTimeout(r, 150));
const now = () => Math.floor(Date.now() / 1000);
let seeded = false;

// A few meetings at Kiama, around today.
function seed() {
  if (seeded) return;
  seeded = true;
  const at = (days: number, hour: number, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, minute, 0, 0);
    return Math.floor(d.getTime() / 1000);
  };
  const add = (title: string, startsAt: number, extra: Partial<Meeting> = {}) =>
    rows.push({
      id: newId(),
      locationId: 'kiama',
      title,
      description: '',
      startsAt,
      startedAt: null,
      finishedAt: null,
      status: 'PLANNED',
      version: 1,
      createdBy: 'sam.lee@example.com',
      updatedBy: null,
      ...extra,
    });
  add('Monthly unit meeting', at(11, 19, 30), { description: 'Training room' });
  add('Training planning', at(22, 9));
  add('Storm season briefing', at(-14, 19), {
    description: 'Training room',
    startedAt: at(-14, 19, 5),
    finishedAt: at(-14, 20, 30),
    status: 'FINISHED',
  });
  add('Monthly unit meeting', at(-28, 19, 30), {
    startedAt: at(-28, 19, 30),
    finishedAt: at(-28, 21),
    status: 'FINISHED',
  });
}

function live(id: string): Meeting {
  seed();
  const row = rows.find((m) => m.id === id);
  if (!row) throw new GraphQLRequestError('Meeting not found', 'NOT_FOUND');
  return row;
}

// The row to change, if `expectedVersion` is current.
function current(id: string, expectedVersion: number): Meeting {
  const row = live(id);
  if (row.version !== expectedVersion) {
    throw new GraphQLRequestError('This meeting was changed by someone else. Reload it and try again.', 'CONFLICT');
  }
  return row;
}

function check(input: MeetingInput): MeetingInput {
  const title = input.title.trim();
  if (!title) throw new GraphQLRequestError('A meeting needs a title', 'BAD_REQUEST');
  return { title, description: input.description.trim(), startsAt: input.startsAt };
}

function change(row: Meeting, fields: Partial<Meeting>): Meeting {
  Object.assign(row, fields, { version: row.version + 1, updatedBy: ME });
  return { ...row };
}

export const mockMeetingsApi: MeetingsApi = {
  async list(locationId, { startsAfter, startsBefore, newestFirst, limit }) {
    await delay();
    seed();
    const found = rows
      .filter(
        (m) =>
          m.locationId === locationId &&
          (startsAfter === undefined || m.startsAt >= startsAfter) &&
          (startsBefore === undefined || m.startsAt < startsBefore),
      )
      .sort((a, b) => (newestFirst ? b.startsAt - a.startsAt : a.startsAt - b.startsAt));
    return found.slice(0, Math.min(limit ?? 50, 200)).map((m) => ({ ...m }));
  },

  async get(id) {
    await delay();
    seed();
    const row = rows.find((m) => m.id === id);
    return row ? { ...row } : null;
  },

  async create(locationId, input) {
    await delay();
    seed();
    const row: Meeting = {
      id: newId(),
      locationId,
      ...check(input),
      startedAt: null,
      finishedAt: null,
      status: 'PLANNED',
      version: 1,
      createdBy: ME,
      updatedBy: null,
    };
    rows.push(row);
    return { ...row };
  },

  async update(id, expectedVersion, input) {
    await delay();
    return change(current(id, expectedVersion), check(input));
  },

  async remove(id) {
    await delay();
    const row = live(id);
    rows.splice(rows.indexOf(row), 1);
  },

  async start(id, expectedVersion) {
    await delay();
    const row = current(id, expectedVersion);
    if (row.status === 'IN_PROGRESS') throw new GraphQLRequestError('The meeting is already under way', 'BAD_REQUEST');
    return change(row, { startedAt: row.startedAt ?? now(), finishedAt: null, status: 'IN_PROGRESS' });
  },

  async finish(id, expectedVersion) {
    await delay();
    const row = current(id, expectedVersion);
    if (row.status !== 'IN_PROGRESS') throw new GraphQLRequestError('The meeting isn’t under way', 'BAD_REQUEST');
    return change(row, { finishedAt: now(), status: 'FINISHED' });
  },
};
