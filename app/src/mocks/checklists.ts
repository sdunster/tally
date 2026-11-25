import { GraphQLRequestError } from '@/api/graphql';
import type { Checklist, ChecklistInput, ChecklistsApi } from '@/checklists/types';

// An in-memory stand-in for the Checklists API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the same rules as the server, so the screens can be tried without one.
// State lasts until the app reloads.

const ME = 'Alex Morgan';

let nextId = 1;
const id = () => `mock-checklist-${nextId++}`;
const now = () => Math.floor(Date.now() / 1000);

const rows: Checklist[] = [];

function check(input: ChecklistInput): ChecklistInput {
  const name = input.name.trim();
  if (!name) throw new GraphQLRequestError('A checklist needs a name', 'BAD_REQUEST');
  if (input.items.length === 0) throw new GraphQLRequestError('A checklist needs at least one item', 'BAD_REQUEST');
  if (input.items.length > 100) {
    throw new GraphQLRequestError('A checklist can have at most 100 items', 'BAD_REQUEST');
  }
  const items = input.items.map((item) => item.trim());
  if (items.some((item) => !item)) throw new GraphQLRequestError('A checklist item can’t be blank', 'BAD_REQUEST');
  return { name, description: input.description?.trim() || null, items };
}

function seed(locationId: string, createdBy: string, input: ChecklistInput) {
  rows.push({ id: id(), locationId, ...input, version: 1, createdBy, updatedAt: now() - 86400, updatedBy: createdBy });
}

seed('kiama', 'Sam Lee', {
  name: 'Vehicle pre-start',
  description: 'Before a vehicle leaves the shed.',
  items: [
    'Walk around: no new damage, nothing underneath',
    'Tyres inflated, tread and wheel nuts OK',
    'Lights, indicators and beacons work',
    'Fuel above half',
    'Oil and coolant levels',
    'Radio on and tested',
    'First aid kit and extinguisher on board',
    'Log book filled in',
  ],
});
seed('kiama', 'Priya Nair', {
  name: 'Shed lock-up',
  description: null,
  items: ['Roller doors down and locked', 'Chargers on', 'Lights and heaters off', 'Alarm set'],
});
seed('ku-ring-gai', 'Sam Lee', {
  name: 'Chainsaw before use',
  description: 'Each saw, each day it is used.',
  items: ['Chain sharp and tensioned', 'Chain brake works', 'Bar oil and fuel topped up', 'PPE on'],
});

const delay = () => new Promise((r) => setTimeout(r, 150));

function find(checklistId: string): Checklist {
  const row = rows.find((r) => r.id === checklistId);
  if (!row) throw new GraphQLRequestError(`Checklist with ID ${checklistId} missing`, 'NOT_FOUND');
  return row;
}

export const mockChecklistsApi: ChecklistsApi = {
  async checklists(locationId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map((r) => ({ ...r }));
  },
  async checklist(checklistId) {
    await delay();
    const row = rows.find((r) => r.id === checklistId);
    return row ? { ...row } : null;
  },
  async createChecklist(locationId, input) {
    await delay();
    const row: Checklist = {
      id: id(),
      locationId,
      ...check(input),
      version: 1,
      createdBy: ME,
      updatedAt: now(),
      updatedBy: ME,
    };
    rows.push(row);
    return { ...row };
  },
  async updateChecklist(checklistId, expectedVersion, input) {
    await delay();
    const row = find(checklistId);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This checklist was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    Object.assign(row, check(input), { version: row.version + 1, updatedAt: now(), updatedBy: ME });
    return { ...row };
  },
  async deleteChecklist(checklistId) {
    await delay();
    rows.splice(rows.indexOf(find(checklistId)), 1);
  },
};
