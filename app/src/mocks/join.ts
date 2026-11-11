import { GraphQLRequestError } from '@/api/graphql';
import type { InstanceLocation, JoinApi, JoinRequest, OnboardingInstance } from '@/join/types';

import { mockUnits } from './units';

// An in-memory stand-in for the join API, used with EXPO_PUBLIC_MOCK_AUTH=1. The mock
// member already has units and a person, so onboarding is reached from Profile ›
// Join or create a unit. The code `mock-join-code` is a live join code. State lasts until
// the app reloads.

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));
const now = () => Math.floor(Date.now() / 1000);

export const MOCK_JOIN_TOKEN = 'mock-join-code';

const INSTANCE = {
  id: 'nsw-ses',
  name: 'NSW SES',
  joinInstructions: 'Sign in with your NSW SES email address (ses.nsw.gov.au).',
};

let person: OnboardingInstance['person'] = { id: 'mock-person', name: 'Alex Morgan' };
let requests: JoinRequest[] = [];
const others: InstanceLocation[] = ['Bega Valley Unit', 'Wollongong Unit', 'Sutherland Unit'].map((name) => ({
  id: name.toLowerCase().replace(/\W+/g, '-'),
  name,
  viewerIsMember: false,
  viewerHasRequested: false,
}));

function locations(): InstanceLocation[] {
  const mine = mockUnits.map((u) => ({ id: u.id, name: u.name, viewerIsMember: true, viewerHasRequested: false }));
  const all = [
    ...mine,
    ...others.map((l) => ({ ...l, viewerHasRequested: requests.some((r) => r.locationId === l.id) })),
  ];
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

function find(id: string): InstanceLocation {
  const location = locations().find((l) => l.id === id);
  if (!location) throw new GraphQLRequestError(`Location with ID ${id} missing`, 'NOT_FOUND');
  return location;
}

export const mockJoinApi: JoinApi = {
  async onboarding() {
    await delay();
    return [{ instance: INSTANCE, person, joinRequests: [...requests] }];
  },

  async createPerson(_instanceId, name) {
    await delay();
    person ??= { id: 'mock-person', name: name.trim() };
    return person;
  },

  async createLocation(_instanceId, name) {
    await delay();
    const unit = { id: `mock-${Date.now()}`, name: name.trim() };
    mockUnits.push(unit);
    return unit;
  },

  async instanceLocations() {
    await delay();
    return locations();
  },

  async requestToJoin(locationId) {
    await delay();
    const location = find(locationId);
    if (location.viewerIsMember) throw new GraphQLRequestError('You’re already a member of this unit', 'BAD_REQUEST');
    const existing = requests.find((r) => r.locationId === locationId);
    if (existing) return existing;
    const request = { locationId, locationName: location.name, createdAt: now() };
    requests.push(request);
    return request;
  },

  async cancelRequest(locationId) {
    await delay();
    requests = requests.filter((r) => r.locationId !== locationId);
  },

  async joinCodePreview(token) {
    await delay();
    if (token !== MOCK_JOIN_TOKEN) return null;
    return {
      locationName: 'Wollongong Unit',
      instanceName: INSTANCE.name,
      joinInstructions: INSTANCE.joinInstructions,
      expiresAt: now() + 20 * 60,
    };
  },

  async joinWithCode(token) {
    await delay();
    if (token !== MOCK_JOIN_TOKEN) {
      throw new GraphQLRequestError(
        'That join code has expired. Ask the unit’s admin to show it again.',
        'BAD_REQUEST',
      );
    }
    const unit = { id: 'wollongong-unit', name: 'Wollongong Unit' };
    if (!mockUnits.some((u) => u.id === unit.id)) mockUnits.push(unit);
    return unit;
  },
};
