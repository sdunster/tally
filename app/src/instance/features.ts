import type { GraphQLRequest } from '@/api/graphql';
import type { Environment } from '@/auth/environment';

// The optional parts of Tally an instance turns on (`InstanceFeature` in the API). Off
// unless the user's instance lists them.
export type InstanceFeature = 'SIGN_IN' | 'WIFI' | 'CONTACT_SYNC';

export const ALL_FEATURES: InstanceFeature[] = ['SIGN_IN', 'WIFI', 'CONTACT_SYNC'];

// The features of the instance the user is in. The SESLogin backends predate instances and
// have all of them.
export async function fetchFeatures(request: GraphQLRequest, environment: Environment): Promise<InstanceFeature[]> {
  if (environment.id !== 'prod') return ALL_FEATURES;
  const data = await request<{ tallyViewer: { instance: { features: string[] } | null } }>(
    'query TallyInstanceFeatures { tallyViewer { instance { features } } }',
  );
  return parseFeatures(data.tallyViewer.instance?.features ?? []);
}

// Drops names this version of the app doesn't know, so a newer server can add features.
export function parseFeatures(names: unknown): InstanceFeature[] {
  if (!Array.isArray(names)) return [];
  return ALL_FEATURES.filter((f) => names.includes(f));
}
