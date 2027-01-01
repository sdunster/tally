import type { Href } from 'expo-router';

// What a vehicle's QR code holds: `https://tally.sdunster.com/readiness/<type>?id=<call sign>`.
export type ReadinessLink = { classId: string; id?: string };

// One opened while signed out, for once they've signed in. In memory: if the app is closed
// first, they scan again.
let pending: ReadinessLink | null = null;
export const pendingReadiness = {
  get: () => pending,
  set: (link: ReadinessLink | null) => {
    pending = link;
  },
};

// The screen for it, over More.
export function readinessHref({ classId, id }: ReadinessLink): Href {
  return { pathname: '/(tabs)/(more)/readiness-class', params: { classId, ...(id ? { id } : {}) } };
}
