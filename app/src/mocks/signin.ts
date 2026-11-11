import { GraphQLRequestError } from '@/api/graphql';
import { nowSeconds } from '@/signin/time';
import type { QuickPick, SignInApi, SignInCategory, SignInPeriod, WhosHereEntry } from '@/signin/types';

import { PRIMARY_UNIT_ID, mockUnits } from './units';

// An in-memory stand-in for SESLogin's self sign-in API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It applies the same checks as the server, so the screens can be tried without one.
// The member can sign in at either mock unit, separately at each. State lasts until the
// app reloads.
//
// Two environment variables change where it starts:
//   EXPO_PUBLIC_MOCK_SIGNED_IN_HOURS_AGO=13  already signed in at the primary unit that many
//                                            hours ago, to try the "Did you forget to sign
//                                            out?" step
//   EXPO_PUBLIC_MOCK_UNLINKED=1              an account with no linked member

const hoursAgo = Number(process.env.EXPO_PUBLIC_MOCK_SIGNED_IN_HOURS_AGO);
const unlinked = process.env.EXPO_PUBLIC_MOCK_UNLINKED === '1';

let version = 1;
// The member's open period at each unit, by unit id.
const open: Record<string, SignInPeriod | null> = {
  [PRIMARY_UNIT_ID]:
    Number.isFinite(hoursAgo) && hoursAgo > 0
      ? { id: 'period-1', version, startTime: nowSeconds() - Math.round(hoursAgo * 3600), endTime: null }
      : null,
};
let nextPeriod = 2;

let nextId = 1;
function category(
  name: string,
  shortName: string,
  groupName: string | null,
  icon: string,
  enabled = true,
): SignInCategory {
  return { id: `cat-${nextId++}`, name, shortName, groupName, icon, enabled };
}

const OPERATIONS = 'Operations';
const TRAINING = 'Training';
const UNIT = 'Unit activities';

const categories: SignInCategory[] = [
  category('Flood boat operations', 'Flood boat', OPERATIONS, 'flood_boat'),
  category('Flood rescue (land based)', 'Flood rescue land', OPERATIONS, 'flood_rescue_land'),
  category('Storm response', 'Storm', OPERATIONS, 'storm'),
  category('Land search', 'Land search', OPERATIONS, 'land_search'),
  category('Animal rescue', 'Animal', OPERATIONS, 'animal'),
  category('Assist NSW Ambulance', 'Assist ambulance', OPERATIONS, 'assist_ambulance'),
  category('Assist NSW Police', 'Assist police', OPERATIONS, 'assist_police'),
  category('Assist NSW RFS', 'Assist RFS', OPERATIONS, 'assist_rfs'),
  category('Traffic safety', 'Traffic safety', OPERATIONS, 'traffic_safety'),
  category('Tsunami', 'Tsunami', OPERATIONS, 'tsunami'),
  category('Training', 'Training', TRAINING, 'training'),
  category('First aid training', 'First aid', TRAINING, 'first_aid'),
  category('Chainsaw training', 'Chainsaw', TRAINING, 'chain_saw'),
  category('Map and navigation', 'Map navigation', TRAINING, 'map_navigation'),
  category('Operate communications equipment', 'Comms equipment', TRAINING, 'operate_comms_equip'),
  category('Swift water rescue', 'Swift water', TRAINING, 'swift_water_rescue'),
  category('Field core skills', 'Field core skills', TRAINING, 'field_core_skills'),
  category('Fundamentals', 'Fundamentals', TRAINING, 'fundamentals'),
  category('Unit meeting', 'Meeting', UNIT, 'meeting'),
  category('Equipment maintenance', 'Maintain equipment', UNIT, 'maintenance_equipment'),
  category('Building and land maintenance', 'Maintain building', UNIT, 'maintenance_building_land'),
  category('Administration', 'Administration', UNIT, 'administration'),
  category('Fitness', 'Fitness', UNIT, 'fitness'),
  category('Public relations', 'Public relations', UNIT, 'public_relations'),
  category('Media', 'Media', UNIT, 'media'),
  // Never offered: disabled, or (with groups in use) without a group.
  category('Retired activity', 'Retired', UNIT, 'other', false),
  category('Old uncategorised activity', 'Old activity', null, 'other'),
];

// The others signed in at each unit, started relative to now so every colour shows.
const MINUTE = 60;
const others: Record<string, WhosHereEntry[]> = Object.fromEntries(
  Object.entries({
    [PRIMARY_UNIT_ID]: [
      { id: 'period-x1', name: 'Jordan Lee', guest: false, ago: 14 * 3600 + 20 * MINUTE },
      { id: 'period-x2', name: 'Priya Nair', guest: false, ago: 9 * 3600 + 5 * MINUTE },
      { id: 'period-x3', name: 'Sam Whitfield', guest: false, ago: 7 * 3600 + 30 * MINUTE },
      { id: 'period-x4', name: 'Chris (Fire and Rescue NSW)', guest: true, ago: 4 * 3600 + 10 * MINUTE },
      { id: 'period-x5', name: 'Mia Tran', guest: false, ago: 90 * MINUTE },
      { id: 'period-x6', name: 'Dana (visitor)', guest: true, ago: 12 * MINUTE },
    ],
    'ku-ring-gai': [
      { id: 'period-y1', name: 'Taylor Brooks', guest: false, ago: 2 * 3600 + 15 * MINUTE },
      { id: 'period-y2', name: 'Noah Kim', guest: false, ago: 40 * MINUTE },
    ],
  }).map(([unit, list]) => [
    unit,
    list.map(({ ago, ...rest }) => ({ ...rest, startTime: nowSeconds() - ago, isMe: false })),
  ]),
);

// Everyone signed in at a unit, oldest first, with the member's own entry (isMe) when they are in.
function whosHere(unitId: string): WhosHereEntry[] {
  const mine = open[unitId];
  const me: WhosHereEntry[] = mine
    ? [{ id: mine.id, name: 'Alex Morgan', guest: false, startTime: mine.startTime, isMe: true }]
    : [];
  return [...(others[unitId] ?? []), ...me].sort((a, b) => a.startTime - b.startTime);
}

const byName = (name: string) => categories.find((c) => c.name === name)!;

const quickPick: QuickPick = {
  personCategories: ['Storm response', 'Unit meeting', 'Training'].map((n) => ({ category: byName(n) })),
  locationCategories: ['Unit meeting', 'Flood boat operations', 'Land search', 'Storm response'].map((n) => ({
    category: byName(n),
  })),
};

const person = { id: 'mock-person', firstName: 'Alex', lastName: 'Morgan' };

function bad(message: string, code = 'BAD_REQUEST'): never {
  throw new GraphQLRequestError(message, code);
}

// The unit asked for (home when null), refusing one the member can't use, as the server does.
function unitFor(locationId: string | null) {
  const unit = mockUnits.find((u) => u.id === (locationId ?? PRIMARY_UNIT_ID));
  if (!unit) bad('Not authorized for this location', 'FORBIDDEN');
  return unit;
}

export const mockSignInApi: SignInApi = {
  async units() {
    return { units: mockUnits, primaryUnitId: PRIMARY_UNIT_ID };
  },

  async status(locationId) {
    if (unlinked) return null;
    const unit = unitFor(locationId);
    const mine = open[unit.id];
    return { person, location: unit, openPeriod: mine ? { ...mine } : null, whosHere: whosHere(unit.id) };
  },

  async quickPick(locationId) {
    if (unlinked) return null;
    unitFor(locationId);
    return quickPick;
  },

  async categories() {
    return categories;
  },

  async signIn(locationId) {
    if (unlinked) bad('Your account isn’t linked to a member.', 'FORBIDDEN');
    const unit = unitFor(locationId);
    // Idempotent, like the server: signing in twice at a unit returns the open period.
    const period = (open[unit.id] ??= {
      id: `period-${nextPeriod++}`,
      version: ++version,
      startTime: nowSeconds(),
      endTime: null,
    });
    return { ...period };
  },

  async signOut({ id, expectedVersion, startTime, endTime, categoryId }) {
    if (unlinked) bad('Your account isn’t linked to a member.', 'FORBIDDEN');
    // Signing out works at whichever unit the entry is open.
    const unitId = Object.keys(open).find((u) => open[u]?.id === id);
    const period = unitId ? open[unitId] : null;
    if (!unitId || !period) bad('That entry isn’t open any more.', 'NOT_FOUND');
    if (period.version !== expectedVersion) {
      bad('This entry was changed since you opened it. Check it and try again.', 'CONFLICT');
    }
    const picked = categories.find((c) => c.id === categoryId);
    if (!picked) bad('That category doesn’t exist.', 'NOT_FOUND');
    if (!picked.enabled) bad('That category is no longer available.');
    if (endTime <= startTime) bad('The end time must be after the start time.');
    if (endTime > nowSeconds() + 60) bad('The end time can’t be in the future.');
    const done = { ...period, version: ++version, startTime, endTime };
    open[unitId] = null;
    return done;
  },
};
