import { GraphQLRequestError } from '@/api/graphql';
import type { LocateApi, LocationShare, SharedPosition } from '@/locate/types';

// An in-memory stand-in for SESLogin's Locate API, used with EXPO_PUBLIC_MOCK_AUTH=1. It
// follows the same rules as the server (see SESLogin's api/README.md "Locate"): 5 to 60
// minute shares, 1 to 5 minute intervals, and a share showing until 7 minutes after
// its latest position. Two other members are sharing at Hornsby, one of them moving.
// State lasts until the app reloads.

const LINGER_SECONDS = 7 * 60;
const ME = 'mock-me';

const units: Record<string, string> = { hornsby: 'Hornsby Unit', 'ku-ring-gai': 'Ku-ring-gai Unit' };

const now = () => Math.floor(Date.now() / 1000);
const delay = () => new Promise((resolve) => setTimeout(resolve, 200));

type Row = Omit<LocationShare, 'isMine' | 'location' | 'visibleUntil' | 'active'>;

const rows = new Map<string, Row>();

function seed(id: string, name: string, minutesLeft: number, intervalSeconds: number, at: [number, number]) {
  const t = now();
  rows.set(id, {
    id,
    name,
    locationId: 'hornsby',
    latitude: at[0],
    longitude: at[1],
    accuracy: 12,
    altitude: 180,
    altitudeAccuracy: 8,
    heading: null,
    speed: null,
    recordedAt: t - 40,
    updatedAt: t - 30,
    intervalSeconds,
    startedAt: t - 10 * 60,
    endsAt: t + minutesLeft * 60,
  });
}

seed('mock-sam', 'Sam Lee', 20, 60, [-33.7032, 151.1012]);
seed('mock-priya', 'Priya Shah', 45, 300, [-33.7158, 151.0921]);

// Sam is driving north: each read moves them on a little, as if their phone had sent
// a new position.
function drive() {
  const sam = rows.get('mock-sam');
  if (!sam || sam.endsAt <= now() || now() - sam.updatedAt < sam.intervalSeconds) return;
  sam.latitude += 0.0015;
  sam.heading = 10;
  sam.speed = 11;
  sam.recordedAt = now();
  sam.updatedAt = now();
}

function present(r: Row): LocationShare {
  return {
    ...r,
    isMine: r.id === ME,
    location: { id: r.locationId, name: units[r.locationId] ?? r.locationId },
    visibleUntil: r.updatedAt + LINGER_SECONDS,
    active: now() < r.endsAt,
  };
}

const showing = (r: Row) => r.updatedAt + LINGER_SECONDS > now();

function place(row: Row, position: SharedPosition) {
  Object.assign(row, position, { recordedAt: Math.min(position.recordedAt, now()), updatedAt: now() });
  if (row.heading !== null && row.heading < 0) row.heading = null;
  if (row.speed !== null && row.speed < 0) row.speed = null;
}

export const mockLocateApi: LocateApi = {
  async locationShares(locationId) {
    await delay();
    drive();
    return [...rows.values()]
      .filter((r) => r.locationId === locationId && showing(r))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(present);
  },

  async myLocationShare() {
    await delay();
    const mine = rows.get(ME);
    return mine && showing(mine) ? present(mine) : null;
  },

  async startLocationShare(locationId, durationMinutes, intervalSeconds, position) {
    await delay();
    if (![5, 15, 30, 60].includes(durationMinutes)) {
      throw new GraphQLRequestError('A location can be shared for 5, 15, 30 or 60 minutes', 'BAD_REQUEST');
    }
    if (intervalSeconds < 60 || intervalSeconds > 300) {
      throw new GraphQLRequestError('A location can be updated every 1 to 5 minutes', 'BAD_REQUEST');
    }
    const t = now();
    const row: Row = {
      id: ME,
      name: 'Alex Morgan',
      locationId,
      ...position,
      updatedAt: t,
      intervalSeconds,
      startedAt: t,
      endsAt: t + durationMinutes * 60,
    };
    place(row, position);
    rows.set(ME, row);
    return present(row);
  },

  async updateLocationShare(position) {
    await delay();
    const mine = rows.get(ME);
    if (!mine || mine.endsAt <= now()) throw new GraphQLRequestError('Location share not found', 'NOT_FOUND');
    place(mine, position);
    return present(mine);
  },

  async stopLocationShare() {
    await delay();
    return rows.delete(ME);
  },
};
