import { GraphQLRequestError } from '@/api/graphql';
import type { SignIn, SignInsApi } from '@/signins/types';

// An in-memory stand-in for SESLogin's Tally sign-ins API, used with
// EXPO_PUBLIC_MOCK_AUTH=1: this device and two others. State lasts until the app reloads.

const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

let rows: SignIn[] = [
  {
    id: 'mock-signin-here',
    clientName: 'Tally',
    createdAt: now() - 5 * DAY,
    lastUsedAt: now(),
    refreshExpiresAt: now() + 30 * DAY,
    isCurrent: true,
  },
  {
    id: 'mock-signin-ipad',
    clientName: 'Tally',
    createdAt: now() - 20 * DAY,
    lastUsedAt: now() - 2 * DAY,
    refreshExpiresAt: now() + 28 * DAY,
    isCurrent: false,
  },
  {
    id: 'mock-signin-old-phone',
    clientName: 'Tally',
    createdAt: now() - 80 * DAY,
    lastUsedAt: now() - 25 * DAY,
    refreshExpiresAt: now() + 5 * DAY,
    isCurrent: false,
  },
];

export const mockSignInsApi: SignInsApi = {
  async list() {
    return rows.map((r) => ({ ...r }));
  },

  async revoke(id) {
    if (!rows.some((r) => r.id === id)) throw new GraphQLRequestError('Sign-in not found', 'NOT_FOUND');
    rows = rows.filter((r) => r.id !== id);
  },
};
