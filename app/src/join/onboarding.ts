import type { InstanceLocation, OnboardingInstance } from './types';

// Whether a signed-in user belongs to no unit, so Tally offers to create or join one
// instead of its apps. `units` is null until loaded (or if it couldn't be): the apps show then.
export function needsOnboarding(signedIn: boolean, units: readonly unknown[] | null): boolean {
  return signedIn && units !== null && units.length === 0;
}

export type OnboardingStep =
  // Nothing to join: no instance accepts the user's email and they have no person.
  | { kind: 'none' }
  // Several instances, and none chosen yet.
  | { kind: 'pick'; entries: OnboardingInstance[] }
  // They must give a name before anything else.
  | { kind: 'name'; entry: OnboardingInstance }
  | { kind: 'choices'; entry: OnboardingInstance };

// Where onboarding is up to. With one instance it is chosen for them; with several, by
// `instanceId`.
export function chooseStep(entries: OnboardingInstance[], instanceId: string | null | undefined): OnboardingStep {
  if (entries.length === 0) return { kind: 'none' };
  const entry = entries.length === 1 ? entries[0] : entries.find((e) => e.instance.id === instanceId);
  if (!entry) return { kind: 'pick', entries };
  return entry.person ? { kind: 'choices', entry } : { kind: 'name', entry };
}

export type LocationState = 'member' | 'requested' | 'available';

// How a unit in the "request to join" list reads. `requestedIds` are requests made since the
// list was loaded, which the API may not show yet.
export function locationState(location: InstanceLocation, requestedIds: ReadonlySet<string>): LocationState {
  if (location.viewerIsMember) return 'member';
  return location.viewerHasRequested || requestedIds.has(location.id) ? 'requested' : 'available';
}

// The units whose names contain `query`, ignoring case.
export function filterLocations(locations: InstanceLocation[], query: string): InstanceLocation[] {
  const q = query.trim().toLowerCase();
  return q ? locations.filter((l) => l.name.toLowerCase().includes(q)) : locations;
}

// A join token waiting for the user to sign in. In memory: if the app is closed first,
// they scan again.
let pendingToken: string | null = null;
export const pendingJoin = {
  get: () => pendingToken,
  set: (token: string | null) => {
    pendingToken = token;
  },
};

// Loads the user's units until there is one, for the moment after joining or creating a unit
// when the API's list of memberships may not show it yet. Resolves to whether one appeared.
export async function reloadUntilUnit(
  reload: () => Promise<number | null>,
  { tries = 6, waitMs = 700 }: { tries?: number; waitMs?: number } = {},
): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (((await reload()) ?? 0) > 0) return true;
    if (i < tries - 1) await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return false;
}
