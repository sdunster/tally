import {
  chooseStep,
  filterLocations,
  locationState,
  needsOnboarding,
  pendingJoin,
  reloadUntilUnit,
} from '../onboarding';
import type { InstanceLocation, OnboardingInstance } from '../types';

const entry = (id: string, named: boolean): OnboardingInstance => ({
  instance: { id, name: id.toUpperCase(), joinInstructions: null },
  person: named ? { id: `p-${id}`, name: 'Sam' } : null,
  joinRequests: [],
});

describe('needsOnboarding', () => {
  it('is for a signed-in user whose units have loaded empty', () => {
    expect(needsOnboarding(true, [])).toBe(true);
  });
  it('is not while loading, with units, or signed out', () => {
    expect(needsOnboarding(true, null)).toBe(false);
    expect(needsOnboarding(true, [{}])).toBe(false);
    expect(needsOnboarding(false, [])).toBe(false);
  });
});

describe('chooseStep', () => {
  it('has nothing to offer without an instance', () => {
    expect(chooseStep([], null)).toEqual({ kind: 'none' });
  });
  it('skips the choice of instance when there is one', () => {
    expect(chooseStep([entry('a', true)], null).kind).toBe('choices');
    expect(chooseStep([entry('a', false)], 'zzz').kind).toBe('name');
  });
  it('asks which instance when there are several', () => {
    const entries = [entry('a', true), entry('b', false)];
    expect(chooseStep(entries, null).kind).toBe('pick');
    expect(chooseStep(entries, 'nope').kind).toBe('pick');
    expect(chooseStep(entries, 'a').kind).toBe('choices');
    expect(chooseStep(entries, 'b').kind).toBe('name');
  });
});

describe('locationState', () => {
  const loc = (patch: Partial<InstanceLocation>): InstanceLocation => ({
    id: 'k',
    name: 'Kiama',
    viewerIsMember: false,
    viewerHasRequested: false,
    ...patch,
  });
  it('shows member, requested or available', () => {
    expect(locationState(loc({ viewerIsMember: true }), new Set())).toBe('member');
    expect(locationState(loc({ viewerHasRequested: true }), new Set())).toBe('requested');
    expect(locationState(loc({}), new Set(['k']))).toBe('requested');
    expect(locationState(loc({}), new Set())).toBe('available');
  });
});

describe('filterLocations', () => {
  const list = ['Kiama Unit', 'Ku-ring-gai Unit'].map((name, i) => ({
    id: String(i),
    name,
    viewerIsMember: false,
    viewerHasRequested: false,
  }));
  it('matches names ignoring case', () => {
    expect(filterLocations(list, ' KIA ').map((l) => l.name)).toEqual(['Kiama Unit']);
    expect(filterLocations(list, '')).toHaveLength(2);
  });
});

describe('pendingJoin', () => {
  it('holds a token until cleared', () => {
    pendingJoin.set('abc');
    expect(pendingJoin.get()).toBe('abc');
    pendingJoin.set(null);
    expect(pendingJoin.get()).toBeNull();
  });
});

describe('reloadUntilUnit', () => {
  it('stops as soon as a unit appears', async () => {
    const reload = jest.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(null).mockResolvedValueOnce(1);
    expect(await reloadUntilUnit(reload, { waitMs: 0 })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(3);
  });
  it('gives up after the tries', async () => {
    const reload = jest.fn().mockResolvedValue(0);
    expect(await reloadUntilUnit(reload, { tries: 3, waitMs: 0 })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(3);
  });
});
