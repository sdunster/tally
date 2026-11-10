import { GraphQLRequestError } from '@/api/graphql';
import type { Passkey, PasskeysApi } from '@/passkeys/types';

// An in-memory stand-in for SESLogin's Tally passkeys API, used with
// EXPO_PUBLIC_MOCK_AUTH=1. Like the server, names are trimmed and 1–100 characters.
// The mock member has a SESLogin user alongside them (the mock sign-in gives them an
// email), so one passkey is the user's. State lasts until the app reloads.

const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

let rows: Passkey[] = [
  {
    id: 'mock-passkey-phone',
    name: 'Saved at Tally sign-in',
    createdAt: now() - 3 * DAY,
    lastUsedAt: now() - DAY,
    signsInToSeslogin: false,
  },
  {
    id: 'mock-passkey-laptop',
    name: 'MacBook Touch ID',
    createdAt: now() - 40 * DAY,
    lastUsedAt: null,
    signsInToSeslogin: true,
  },
];

function find(id: string): Passkey {
  const row = rows.find((p) => p.id === id);
  if (!row) throw new GraphQLRequestError('Passkey not found', 'NOT_FOUND');
  return row;
}

export const mockPasskeysApi: PasskeysApi = {
  async list() {
    return [...rows].sort((a, b) => b.createdAt - a.createdAt);
  },

  async rename(id, name) {
    const trimmed = name.trim();
    if (!trimmed) throw new GraphQLRequestError('Give the passkey a name', 'BAD_REQUEST');
    if (trimmed.length > 100) {
      throw new GraphQLRequestError('A passkey’s name can be at most 100 characters', 'BAD_REQUEST');
    }
    const row = find(id);
    row.name = trimmed;
    return { ...row };
  },

  async remove(id) {
    find(id);
    rows = rows.filter((p) => p.id !== id);
  },

  // No browser or email code in mock mode: the passkey is saved straight away, as the
  // member's own.
  async add() {
    rows.push({
      id: `mock-passkey-${Date.now()}`,
      name: 'Added in Tally',
      createdAt: now(),
      lastUsedAt: null,
      signsInToSeslogin: false,
    });
    return 'saved';
  },
};
