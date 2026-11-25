import { GraphQLRequestError } from '@/api/graphql';
import type { Checklist, ChecklistInput, ChecklistRun, ChecklistRunSummary, ChecklistsApi } from '@/checklists/types';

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

// Runs, each with its own copy of the checklist's name and items.
const runs: ChecklistRun[] = [];

function summary(run: ChecklistRun): ChecklistRunSummary {
  const { items: _items, ...rest } = run;
  return { ...rest };
}

function copy(run: ChecklistRun): ChecklistRun {
  return { ...run, items: run.items.map((i) => ({ ...i })) };
}

// A run of `name` started `minutesAgo` by `startedBy`, with the first `checked` items
// checked a minute apart, and finished two minutes after the last when `finished`.
function seedRun(name: string, startedBy: string, minutesAgo: number, checked: number, finished: boolean) {
  const checklist = rows.find((r) => r.name === name);
  if (!checklist) throw new Error(`No mock checklist called ${name}`);
  const startedAt = now() - minutesAgo * 60;
  const finishedAt = finished ? startedAt + (checked + 2) * 60 : null;
  runs.push({
    id: id(),
    checklistId: checklist.id,
    name: checklist.name,
    locationId: checklist.locationId,
    itemCount: checklist.items.length,
    checkedCount: Math.min(checked, checklist.items.length),
    startedAt,
    startedBy,
    finished,
    finishedAt,
    finishedBy: finished ? startedBy : null,
    items: checklist.items.map((text, index) => ({
      index,
      text,
      checked: index < checked,
      checkedAt: index < checked ? startedAt + (index + 1) * 60 : null,
      checkedBy: index < checked ? startedBy : null,
    })),
  });
}

seedRun('Vehicle pre-start', 'Sam Lee', 12, 3, false);
seedRun('Shed lock-up', 'Priya Nair', 60 * 20, 4, true);
seedRun('Vehicle pre-start', 'Jordan Lee', 60 * 26, 7, true);
seedRun('Vehicle pre-start', 'Sam Lee', 60 * 24 * 8, 8, true);

const delay = () => new Promise((r) => setTimeout(r, 150));

function findRun(runId: string): ChecklistRun {
  const run = runs.find((r) => r.id === runId);
  if (!run) throw new GraphQLRequestError(`Checklist run with ID ${runId} missing`, 'NOT_FOUND');
  return run;
}

function checkInProgress(run: ChecklistRun) {
  if (run.finished) {
    throw new GraphQLRequestError('This checklist has already been finished. Refresh to see the result.', 'CONFLICT');
  }
}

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
  async runs(locationId, state, filter = {}) {
    await delay();
    const { checklistId, startedBefore, limit = 50 } = filter;
    return runs
      .filter(
        (r) =>
          r.locationId === locationId &&
          r.finished === (state === 'FINISHED') &&
          (!checklistId || r.checklistId === checklistId) &&
          (startedBefore === undefined || r.startedAt < startedBefore),
      )
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, limit)
      .map(summary);
  },
  async run(runId) {
    await delay();
    const run = runs.find((r) => r.id === runId);
    return run ? copy(run) : null;
  },
  async startChecklist(checklistId) {
    await delay();
    const checklist = find(checklistId);
    const run: ChecklistRun = {
      id: id(),
      checklistId,
      name: checklist.name,
      locationId: checklist.locationId,
      itemCount: checklist.items.length,
      checkedCount: 0,
      startedAt: now(),
      startedBy: ME,
      finished: false,
      finishedAt: null,
      finishedBy: null,
      items: checklist.items.map((text, index) => ({ index, text, checked: false, checkedAt: null, checkedBy: null })),
    };
    runs.push(run);
    return copy(run);
  },
  async setRunItem(runId, index, checked) {
    await delay();
    const run = findRun(runId);
    checkInProgress(run);
    const item = run.items[index];
    if (!item) throw new GraphQLRequestError(`This checklist has no item ${index}`, 'BAD_REQUEST');
    if (item.checked !== checked) {
      Object.assign(item, { checked, checkedAt: checked ? now() : null, checkedBy: checked ? ME : null });
      run.checkedCount = run.items.filter((i) => i.checked).length;
    }
    return copy(run);
  },
  async finishRun(runId) {
    await delay();
    const run = findRun(runId);
    checkInProgress(run);
    Object.assign(run, { finished: true, finishedAt: now(), finishedBy: ME });
    return copy(run);
  },
  async deleteRun(runId) {
    await delay();
    runs.splice(runs.indexOf(findRun(runId)), 1);
  },
};
