import type { FetchPage } from '@/contacts/api';
import type { Contact, RemoteContact } from '@/contacts/types';

// A stand-in for the SESLogin contacts sync endpoint, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It serves ~12,000 generated members (about the size of the real list) so offline
// search and the initial sync can be exercised at realistic scale.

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
// prettier-ignore
const UNITS = ['Hornsby Unit', 'Ku-ring-gai Unit', 'Ryde Unit', 'Parramatta Unit', 'Penrith Unit', 'Wollongong Unit',
  'Gosford Unit', 'Wyong Unit', 'Lismore City Unit', 'Tamworth Unit', 'Dubbo Unit', 'Wagga Wagga Unit',
  'Albury Unit', 'Bega Unit', 'Broken Hill Unit', 'Coffs Harbour City Unit', 'Maitland City Unit',
  'Blue Mountains East Unit', 'Sutherland Unit', 'Bankstown Unit'];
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

let cache: (Contact & { updatedAt: number })[] | null = null;
function allContacts() {
  if (cache) return cache;
  const rand = rng(42);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const list: (Contact & { updatedAt: number })[] = named.map(([firstName, lastName, role, mobile], i) => ({
    id: `m${i + 1}`,
    firstName,
    lastName,
    preferredName: null,
    memberNumber: String(40070000 + i),
    locationId: 'hornsby',
    unit: 'Hornsby Unit',
    role,
    mobile,
    email: email(firstName, lastName, i),
    updatedAt: 1790000000,
  }));
  for (let i = list.length; i < TOTAL; i++) {
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    const unit = pick(UNITS);
    const n = 400000000 + Math.floor(rand() * 99999999);
    list.push({
      id: `m${i + 1}`,
      firstName,
      lastName,
      preferredName: NICKNAMES[firstName] && rand() < 0.3 ? NICKNAMES[firstName] : null,
      memberNumber: String(40000000 + i),
      locationId: unit.toLowerCase().replace(/[^a-z]+/g, '-'),
      unit,
      role: pick(ROLES),
      mobile: rand() < 0.92 ? `0${String(n).slice(0, 3)} ${String(n).slice(3, 6)} ${String(n).slice(6, 9)}` : null,
      email: rand() < 0.95 ? email(firstName, lastName, i) : null,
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
  if (cursor === DONE) return { contacts: [], nextCursor: DONE, hasMore: false };
  const start = cursor ? Number(cursor) : 0;
  const all = allContacts();
  const contacts: RemoteContact[] = all.slice(start, start + limit);
  const end = start + contacts.length;
  const hasMore = end < all.length;
  return { contacts, nextCursor: hasMore ? String(end) : DONE, hasMore, total: all.length };
};

// One generated member, for the other mocks (e.g. who is in a mock on-call role).
export function mockContact(id: string): Contact | undefined {
  return allContacts().find((c) => c.id === id);
}
