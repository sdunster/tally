import { GraphQLRequestError } from '@/api/graphql';
import { textParty } from '@/parties/logic';
import type { Party } from '@/parties/types';
import type { ReservableEquipment, Reservation, ReservationInput, ReservationsApi } from '@/reservations/types';

import { mockEquipmentApi } from './equipment';
import { MOCK_ME, mockCheckParties, mockMember, mockShowParties } from './parties';

// An in-memory stand-in for the equipment reservations API, used with
// EXPO_PUBLIC_MOCK_AUTH=1. It reserves the mock Equipment API's equipment and follows the
// same rules as the server,
// including reporting overlaps without refusing them. State lasts until the app reloads.

const ME_EMAIL = 'alex.morgan@example.com';

let nextId = 1;
const id = () => `mock-reservation-${nextId++}`;

// Who each reservation is for: members (you are `mock-me`; others are the mock contacts),
// unit contacts and free text.
type Row = Omit<
  Reservation,
  'equipment' | 'reservedFor' | 'reservedForMemberIds' | 'reservedForParties' | 'reservedForViewer'
> & { parties: Party[] };
const rows: Row[] = [];

const now = () => Math.floor(Date.now() / 1000);
const delay = () => new Promise((r) => setTimeout(r, 150));

let seeded: Promise<void> | null = null;

// A few reservations of Kiama's equipment, relative to now, with one overlap.
function seed(): Promise<void> {
  seeded ??= mockEquipmentApi.list('kiama').then((equipment) => {
    const named = (name: string) => equipment.find((e) => e.name === name)?.id;
    const hour = 3600;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const day = (days: number, hours: number) => Math.floor(today.getTime() / 1000) + days * 86400 + hours * hour;
    const add = (
      names: string[],
      startTime: number,
      endTime: number,
      reservedFor: string | string[],
      description: string,
    ) => {
      const ids = names.map(named).filter((x): x is string => !!x);
      const at = now() - 86400;
      rows.push({
        id: id(),
        locationId: 'kiama',
        startTime,
        endTime,
        equipmentIds: ids,
        parties:
          typeof reservedFor === 'string'
            ? [textParty(reservedFor)!]
            : reservedFor.map(mockMember).filter((p): p is Party => p !== null),
        description,
        version: 1,
        createdBy: 'sam.lee@example.com',
        updatedBy: null,
        createdAt: at,
        updatedAt: at,
      });
    };
    add(['KMA48'], now() - hour, now() + 2 * hour, 'Sam Lee', 'Driver training around the local area.');
    add(['KMA48', 'Lighting trailer'], day(1, 18), day(1, 22), [MOCK_ME.id!], 'Community night at the hall.');
    add(['Lighting trailer'], day(1, 20), day(2, 2), 'Ku-ring-gai Unit', 'Borrowing the trailer for a search.');
    add(
      ['Flood rescue boat 1', 'KMA45'],
      day(3, 8),
      day(3, 16),
      'Marine Rescue Kiama',
      'Joint exercise on the Minnamurra River.',
    );
    add(['KMA48'], day(6, 9), day(6, 12), 'Detailing / clean', '');
    add(['KMA45'], day(8, 9), day(8, 15), ['m3', 'm10', MOCK_ME.id!], 'Chainsaw refresher at the depot.');
  });
  return seeded;
}

function clashes(a: Pick<Row, 'id' | 'startTime' | 'endTime' | 'equipmentIds'>, b: Row) {
  return (
    a.id !== b.id &&
    a.startTime < b.endTime &&
    b.startTime < a.endTime &&
    a.equipmentIds.some((e) => b.equipmentIds.includes(e))
  );
}

async function present(r: Row): Promise<Reservation> {
  const equipment = (await mockEquipmentApi.list(r.locationId)).filter((e) => r.equipmentIds.includes(e.id));
  const { parties, ...rest } = r;
  const shown = mockShowParties(parties);
  return {
    ...rest,
    equipment: equipment.map(({ id: eid, type, name, status }) => ({ id: eid, type, name, status })),
    reservedFor: shown.map((p) => p.name).join(', ') || 'Unknown member',
    reservedForMemberIds: parties.filter((p) => p.kind === 'MEMBER').map((p) => p.id!),
    reservedForParties: shown,
    reservedForViewer: parties.some((p) => p.kind === 'MEMBER' && p.id === MOCK_ME.id),
  };
}

// Who a reservation is for, from the input, as the server decides it: nobody means you.
function who(input: ReservationInput, already: Party[]): Pick<Row, 'parties'> {
  const parties = mockCheckParties(
    input.reservedForParties ?? [],
    already,
    20,
    'A reservation can be for at most 20 people',
  );
  return { parties: parties.length ? parties : [MOCK_ME] };
}

function find(reservationId: string): Row {
  const row = rows.find((r) => r.id === reservationId);
  if (!row) throw new GraphQLRequestError(`Equipment reservation with ID ${reservationId} missing`, 'NOT_FOUND');
  return row;
}

function check(input: ReservationInput, mustEnd: boolean) {
  if (input.equipmentIds.length === 0) {
    throw new GraphQLRequestError('Choose at least one piece of equipment', 'BAD_REQUEST');
  }
  if (input.endTime <= input.startTime) {
    throw new GraphQLRequestError('A reservation must end after it starts', 'BAD_REQUEST');
  }
  if (mustEnd && input.endTime <= now()) {
    throw new GraphQLRequestError('A reservation must end in the future', 'BAD_REQUEST');
  }
}

export const mockReservationsApi: ReservationsApi = {
  async list(locationId, endingAfter) {
    await seed();
    await delay();
    const t = endingAfter ?? now();
    const list = rows
      .filter((r) => r.locationId === locationId && r.endTime > t)
      .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
    return Promise.all(list.map(present));
  },
  async equipment(locationId): Promise<ReservableEquipment[]> {
    const list = await mockEquipmentApi.list(locationId);
    return list.map(({ id: eid, type, name, status }) => ({ id: eid, type, name, status }));
  },
  async get(reservationId) {
    await seed();
    await delay();
    const row = rows.find((r) => r.id === reservationId);
    return row ? present(row) : null;
  },
  async conflicts(locationId, equipmentIds, startTime, endTime, excludeId) {
    await seed();
    await delay();
    const probe = { id: excludeId ?? '', startTime, endTime, equipmentIds };
    const found = rows
      .filter((r) => r.locationId === locationId && clashes(probe, r))
      .sort((a, b) => a.startTime - b.startTime);
    return Promise.all(
      found.map(async (r) => {
        const full = await present(r);
        return {
          id: full.id,
          startTime: full.startTime,
          endTime: full.endTime,
          reservedFor: full.reservedFor,
          equipment: full.equipment.map(({ id: eid, name }) => ({ id: eid, name })),
        };
      }),
    );
  },
  async create(locationId, input) {
    await seed();
    await delay();
    check(input, true);
    const at = now();
    const row: Row = {
      id: id(),
      locationId,
      startTime: input.startTime,
      endTime: input.endTime,
      equipmentIds: [...new Set(input.equipmentIds)],
      ...who(input, []),
      description: input.description.trim(),
      version: 1,
      createdBy: ME_EMAIL,
      updatedBy: null,
      createdAt: at,
      updatedAt: at,
    };
    rows.push(row);
    return present(row);
  },
  async update(reservationId, expectedVersion, input) {
    await delay();
    const row = find(reservationId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This reservation was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    check(input, input.startTime !== row.startTime || input.endTime !== row.endTime);
    if (input.reservedForParties !== undefined) Object.assign(row, who(input, row.parties));
    Object.assign(row, {
      startTime: input.startTime,
      endTime: input.endTime,
      equipmentIds: [...new Set(input.equipmentIds)],
      description: input.description.trim(),
      version: row.version + 1,
      updatedBy: ME_EMAIL,
      updatedAt: now(),
    });
    return present(row);
  },
  async remove(reservationId) {
    await delay();
    rows.splice(rows.indexOf(find(reservationId)), 1);
  },
};
