import type { FetchPage } from '@/contacts/api';
import type { CapabilityTag, Contact, RemoteContact, UnitAssignment } from '@/contacts/types';

import { mockDirectoryUnits } from './directory';
import { mockSyncedSharedContacts } from './sharedcontacts';

// A stand-in for SESLogin's sync endpoint (/api/v1/sync), used with EXPO_PUBLIC_MOCK_AUTH=1.
// It serves ~12,000 generated members (about the size of the real list) so offline
// search and the initial sync can be exercised at realistic scale, and the mock unit
// directory (src/mocks/directory.ts).

const named: [string, string, string, string][] = [
  ['Priya', 'Shah', 'Unit Commander', '0412 345 678'],
  ['Sam', 'Whitfield', 'Deputy Unit Commander', '0423 456 789'],
  ['Jordan', 'Lee', 'Operations Officer', '0434 567 890'],
  ['Mel', 'Carter', 'Training Officer', '0445 678 901'],
  ['Chris', 'Nguyen', 'Community Engagement', '0456 789 012'],
  ['Taylor', 'Brooks', 'Equipment Officer', '0467 890 123'],
  ['Alex', 'Morgan', 'Team Leader', '0478 901 234'],
  ['Riley', 'O’Connor', 'Member', '0489 012 345'],
  ['Hannah', 'Kim', 'Member', '0401 234 567'],
  ['Ben', 'Thompson', 'Vertical Rescue Lead', '0402 345 678'],
  ['Aisha', 'Rahman', 'Member', '0403 456 789'],
  ['Daniel', 'Rossi', 'Logistics Officer', '0404 567 890'],
  ['Emma', 'Walsh', 'Peer Support', '0405 678 901'],
  ['Farid', 'Haddad', 'Member', '0406 789 012'],
  ['Grace', 'Liu', 'Probationary Member', '0407 890 123'],
  ['Isaac', 'Turner', 'Chainsaw Assessor', '0408 901 234'],
  ['Kate', 'Murphy', 'Member', '0409 012 345'],
  ['Liam', 'Patel', 'Storm Team Leader', '0410 123 456'],
  ['Nina', 'Kowalski', 'Admin Officer', '0411 234 567'],
  ['Oscar', 'Bennett', 'Member', '0413 456 789'],
  ['Zara', 'Ahmed', 'Flood Rescue Operator', '0414 567 890'],
];

// prettier-ignore
const FIRST = ['Olivia', 'Noah', 'Charlotte', 'Jack', 'Amelia', 'William', 'Isla', 'Oliver', 'Mia', 'Thomas',
  'Ava', 'James', 'Grace', 'Lucas', 'Chloe', 'Henry', 'Sophie', 'Ethan', 'Zoe', 'Leo', 'Ruby', 'Mason', 'Ella',
  'Lachlan', 'Matilda', 'Cooper', 'Harper', 'Hamish', 'Sienna', 'Mohammed', 'Mei', 'Rahul', 'Ngaire', 'José',
  'Siobhan', 'Thanh', 'Anahera', 'Kirra', 'Darcy', 'Jarrah'];
// prettier-ignore
const LAST = ['Smith', 'Jones', 'Williams', 'Brown', 'Wilson', 'Taylor', 'Nguyen', 'Johnson', 'Martin', 'White',
  'Anderson', 'Walker', 'Thompson', 'Ryan', 'Kelly', 'Harris', 'Lee', 'King', 'Campbell', 'Mitchell', 'Clarke',
  'Singh', 'Tran', 'Papadopoulos', 'Russo', 'O’Brien', 'McDonald', 'Van der Berg', 'Müller', 'Chen', 'Kaur',
  'Fitzgerald', 'Murray', 'Gallagher', 'Hughes', 'Patel', 'Dunn', 'Bui', 'Haddad', 'Moretti'];
// Members belong to the mock directory's units, so a unit's page can list them.
const UNITS = mockDirectoryUnits.filter((u) => u.code);
const ZONES: Record<string, string> = {
  bankstown: 'Metro Zone',
  kiama: 'South Eastern Zone',
  'ku-ring-gai': 'Metro Zone',
  parramatta: 'Metro Zone',
  penrith: 'Metro Zone',
  dubbo: 'Western Zone',
  lismore: 'Northern Zone',
  newcastle: 'Northern Zone',
  'wagga-wagga': 'Southern Zone',
  wollongong: 'Southern Zone',
};
const ROLES = [
  'Member',
  'Member',
  'Member',
  'Member',
  'Member',
  'Probationary Member',
  'Team Leader',
  'Storm Team Leader',
  'Flood Rescue Operator',
  'Training Officer',
  'Peer Support',
  'Logistics Officer',
];
// As SES sends them: the code is the name and the full name is the description.
// prettier-ignore
const CAPABILITIES: CapabilityTag[] = [
  { id: 101, name: 'JR', description: 'Job Ready' },
  { id: 102, name: 'FO', description: 'Field Operator Foundations' },
  { id: 103, name: 'FIELD-ACC', description: 'Field Operator' },
  { id: 104, name: 'FTL-ACC', description: 'Field Team leader' },
  { id: 105, name: 'BEAF-ACC', description: 'beacon Field User' },
  { id: 106, name: 'SWDG-ACC', description: 'Storm and Water Damage (Ground) Operator' },
  { id: 107, name: 'SWDH-ACC', description: 'Storm and Water Damage (Heights) Operator' },
  { id: 108, name: 'CL1-ACC', description: 'Chainsaw Level 1 (Cross cut) Operator' },
  { id: 109, name: 'CL2-ACC', description: 'Chainsaw Level 2 (Felling) Operator' },
  { id: 110, name: 'FRL1-ACC', description: 'Land based Flood Rescue Operator (FRL1)' },
  { id: 111, name: 'BOAT-ACC', description: 'Boat Operator' },
  { id: 112, name: 'FRL2-ACC', description: 'On Water Flood Rescue Operator (FRL2)' },
  { id: 113, name: 'FRL3-ACC', description: 'In Water Flood Rescue Operator (FRL3)' },
  { id: 114, name: 'LS-ACC', description: 'Land Search Operator' },
  { id: 115, name: 'RCR-ACC', description: 'Road Crash Rescue Operator' },
  { id: 116, name: 'GLR2-ACC', description: 'General Land Rescue Operator' },
  { id: 117, name: 'LAR-ACC', description: 'Large Animal Rescue Operator' },
  { id: 118, name: 'VR-ACC2', description: 'Vertical Rescue Operator' },
  { id: 119, name: 'CFR-ACC', description: 'Community First Responder' },
  { id: 120, name: 'DRL1-ACC', description: 'Driver Authorisation Level 1' },
  { id: 121, name: 'DRL2-ACC', description: 'Driver Authorisation Level 2' },
  { id: 122, name: 'HCV1-ACC', description: 'High Clearance Vehicles - Logistics driver' },
  { id: 123, name: 'HCV2-ACC', description: 'High Clearance Vehicles - Operational Driver (General)' },
];

const NICKNAMES: Record<string, string> = {
  William: 'Will',
  Thomas: 'Tom',
  James: 'Jim',
  Matilda: 'Tilly',
  Charlotte: 'Charlie',
};

const TOTAL = 12_000;

// Deterministic so every launch generates the same people.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function email(first: string, last: string, n: number) {
  const clean = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[^A-Za-z]/g, '')
      .toLowerCase();
  return `${clean(first)}.${clean(last)}${n}@example.ses.nsw.gov.au`;
}

type Unit = (typeof UNITS)[number];

// Ranks (such as Unit Commander) and roles go in their unit assignment; "Member" and
// "Probationary Member" are membership types.
function assignment(unit: Unit, role: string, isPrimary: boolean): UnitAssignment {
  const commander = /Commander/.test(role);
  const plain = /Member$/.test(role);
  return {
    entityId: `entity-${unit.id}`,
    name: unit.name,
    code: unit.code,
    locationId: unit.id,
    zone: ZONES[unit.id],
    membershipType: role === 'Probationary Member' ? 'Probationary' : 'Member',
    ranks: commander ? [role] : undefined,
    roles: commander || plain ? undefined : [role],
    isPrimary,
  };
}

// "0412 345 678" → "+61412345678"
function e164(mobile: string) {
  return '+61' + mobile.replace(/\D/g, '').slice(1);
}

type MockContact = Contact & { updatedAt: number };

let cache: MockContact[] | null = null;
function allContacts() {
  if (cache) return cache;
  const rand = rng(42);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const tags = () => CAPABILITIES.filter(() => rand() < 0.25);
  const kiama = UNITS.find((u) => u.id === 'kiama')!;
  const kuringgai = UNITS.find((u) => u.id === 'ku-ring-gai')!;
  const list: MockContact[] = named.map(([firstName, lastName, role, local], i) => {
    const mobile = e164(local);
    return {
      id: `m${i + 1}`,
      firstName,
      lastName,
      preferredName: null,
      memberNumber: String(40070000 + i),
      locationId: kiama.id,
      unit: kiama.name,
      mobile,
      email: email(firstName, lastName, i),
      phones: [
        { number: mobile, types: ['Primary Telephone', 'SMS'] },
        ...(i % 4 === 0 ? [{ number: `(02) 5550 ${String(3000 + i).padStart(4, '0')}`, types: ['Home Phone'] }] : []),
      ],
      capabilityTags: tags(),
      // A few Kiama members also belong to Ku-ring-gai, and one to a Community Action Team.
      units: [
        assignment(kiama, role, true),
        ...(i % 5 === 1 ? [assignment(kuringgai, 'Member', false)] : []),
        ...(i === 4 ? [{ entityId: 'entity-cat-kiama', name: 'Kiama Community Action Team', isPrimary: false }] : []),
      ],
      updatedAt: 1790000000,
    };
  });
  for (let i = list.length; i < TOTAL; i++) {
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    const unit = pick(UNITS);
    const role = pick(ROLES);
    const n = 400000000 + Math.floor(rand() * 99999999);
    const mobile = rand() < 0.92 ? `+61${n}` : null;
    const other = rand() < 0.05 ? pick(UNITS) : null;
    list.push({
      id: `m${i + 1}`,
      firstName,
      lastName,
      preferredName: NICKNAMES[firstName] && rand() < 0.3 ? NICKNAMES[firstName] : null,
      memberNumber: String(40000000 + i),
      locationId: unit.id,
      unit: unit.name,
      mobile,
      email: rand() < 0.95 ? email(firstName, lastName, i) : null,
      phones: mobile ? [{ number: mobile, types: ['Primary Telephone', 'SMS'] }] : [],
      capabilityTags: tags(),
      units: [
        assignment(unit, role, true),
        ...(other && other.id !== unit.id ? [assignment(other, 'Member', false)] : []),
      ],
      updatedAt: 1790000000,
    });
  }
  cache = list;
  return list;
}

const DONE = `done:${TOTAL}`;

export const mockFetchPage: FetchPage = async ({ cursor, limit }) => {
  await new Promise((r) => setTimeout(r, 150));
  // Once a full pass is done there are no further changes to report.
  // The unit list doesn't change either, so it only comes with a full sync's first page.
  // Shared contacts can be edited in mock mode, so like SESLogin's they come again with
  // the next sync (here, every sync: replacing them with the same list is harmless).
  if (cursor === DONE) {
    return { contacts: [], sharedContacts: mockSyncedSharedContacts(), nextCursor: DONE, hasMore: false };
  }
  const start = cursor ? Number(cursor) : 0;
  const all = allContacts();
  const contacts: RemoteContact[] = all.slice(start, start + limit);
  const end = start + contacts.length;
  const hasMore = end < all.length;
  return {
    contacts,
    nextCursor: hasMore ? String(end) : DONE,
    hasMore,
    ...(start === 0
      ? { units: mockDirectoryUnits, sharedContacts: mockSyncedSharedContacts(), total: all.length }
      : {}),
  };
};

// One generated member, for the other mocks (e.g. who is in a mock on-call role).
export function mockContact(id: string): Contact | undefined {
  return allContacts().find((c) => c.id === id);
}
