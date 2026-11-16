import { GraphQLRequestError } from '@/api/graphql';
import { isBlank, MAX_NOTE } from '@/availability/logic';
import type { AvailabilityApi, AvailabilityEntry, AvailabilityMember, AvailabilityStatus } from '@/availability/types';
import { addDays, todaySydney } from '@/tasks/dates';

// An in-memory stand-in for the Availability API, used with EXPO_PUBLIC_MOCK_AUTH=1. The
// mock member is an Admin of the first unit only, as in the mock members API. State
// lasts until the app reloads.

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));
const now = () => Math.floor(Date.now() / 1000);
const ADMIN_UNIT = 'kiama';
const ME = 'mock-person';

const MEMBERS: AvailabilityMember[] = [
  { personId: ME, name: 'Alex Morgan' },
  { personId: 'a2', name: 'Chris Wong' },
  { personId: 'a3', name: 'Jo Lee' },
  { personId: 'a4', name: 'Morgan Reid' },
  { personId: 'a5', name: 'Priya Nair' },
  { personId: 'a6', name: 'Sam Smith' },
  { personId: 'a7', name: 'Taylor Brown' },
  { personId: 'a8', name: 'Yusuf Demir' },
];

type Row = Omit<AvailabilityEntry, 'isMine' | 'name'> & { locationId: string };
const rows: Row[] = [];

const A: AvailabilityStatus = 'AVAILABLE';
const N: AvailabilityStatus = 'IF_NEEDED';
const U: AvailabilityStatus = 'UNAVAILABLE';

// Each member's answers for the days from today: [day, night] or null for none yet.
const SEED: Record<string, ([AvailabilityStatus | null, AvailabilityStatus | null] | null)[]> = {
  [ME]: [[A, U], null, null, [U, U]],
  a2: [
    [A, A],
    [A, N],
    [A, A],
    [U, U],
    [A, null],
  ],
  a3: [
    [U, A],
    [U, A],
    [U, A],
    [N, A],
  ],
  a4: [[N, U], [A, U], null, [A, A], [A, A], [A, A]],
  a5: [
    [A, N],
    [A, A],
    [U, U],
  ],
  a6: [[U, U], [U, U], [A, A], [A, N], null, [N, N]],
  a7: [[A, A]],
};
const NOTES: Record<string, string> = {
  'a3:0': 'Working till 5',
  'a5:2': 'Away till Thursday',
  'a4:0': 'On call for work',
};

for (const locationId of ['kiama', 'ku-ring-gai']) {
  const today = todaySydney();
  for (const [personId, days] of Object.entries(SEED)) {
    days.forEach((answer, i) => {
      // The second unit has heard from fewer people.
      if (!answer || (locationId !== ADMIN_UNIT && i % 2 === 1)) return;
      rows.push({
        locationId,
        personId,
        date: addDays(today, i),
        day: answer[0],
        night: answer[1],
        note: NOTES[`${personId}:${i}`] ?? '',
        updatedAt: now() - (i + 1) * 3600,
      });
    });
  }
}

function present(r: Row): AvailabilityEntry {
  const { locationId: _locationId, ...rest } = r;
  return {
    ...rest,
    name: MEMBERS.find((m) => m.personId === r.personId)?.name ?? '',
    isMine: r.personId === ME,
  };
}

export const mockAvailabilityApi: AvailabilityApi = {
  async load(locationId, from, to) {
    await delay();
    const entries = rows
      .filter((r) => r.locationId === locationId && r.date >= from && r.date <= to)
      .map(present)
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    return { members: [...MEMBERS], entries, viewerIsAdmin: locationId === ADMIN_UNIT };
  },

  async setMine(locationId, date, answer) {
    await delay();
    const note = answer.note.trim();
    if (note.length > MAX_NOTE) {
      throw new GraphQLRequestError(`A note can be at most ${MAX_NOTE} characters`, 'BAD_REQUEST');
    }
    if (date < addDays(todaySydney(), -1)) throw new GraphQLRequestError('That day has passed', 'BAD_REQUEST');
    const at = rows.findIndex((r) => r.locationId === locationId && r.date === date && r.personId === ME);
    if (at >= 0) rows.splice(at, 1);
    const row: Row = { locationId, personId: ME, date, day: answer.day, night: answer.night, note, updatedAt: now() };
    if (!isBlank(row)) rows.push(row);
    return present(row);
  },

  async request(locationId, date) {
    await delay();
    if (locationId !== ADMIN_UNIT) {
      throw new GraphQLRequestError('Only a location admin can do that', 'FORBIDDEN');
    }
    const answered = new Set(
      rows.filter((r) => r.locationId === locationId && r.date === date && (r.day || r.night)).map((r) => r.personId),
    );
    return MEMBERS.filter((m) => m.personId !== ME && !answered.has(m.personId)).length;
  },
};
