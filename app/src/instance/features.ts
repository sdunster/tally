import type { GraphQLRequest } from '@/api/graphql';

// The optional parts of Tally an instance turns on (`InstanceFeature` in the API). Off
// unless the user's instance lists them.
export type InstanceFeature = 'SIGN_IN' | 'WIFI' | 'CONTACT_SYNC';

export const ALL_FEATURES: InstanceFeature[] = ['SIGN_IN', 'WIFI', 'CONTACT_SYNC'];

// The features of the instance the user is in.
export async function fetchFeatures(request: GraphQLRequest): Promise<InstanceFeature[]> {
  const data = await request<{ tallyViewer: { instance: { features: string[] } | null } }>(
    'query TallyInstanceFeatures { tallyViewer { instance { features } } }',
  );
  return parseFeatures(data.tallyViewer.instance?.features ?? []);
}

// Whether Notes has been replaced by Documents (`notesRetired`), so the app hides Notes.
// False on a server from before Documents, which has no such field.
export async function fetchNotesRetired(request: GraphQLRequest): Promise<boolean> {
  try {
    const data = await request<{ notesRetired: boolean }>('query TallyNotesRetired { notesRetired }');
    return data.notesRetired === true;
  } catch {
    return false;
  }
}

// Drops names this version of the app doesn't know, so a newer server can add features.
export function parseFeatures(names: unknown): InstanceFeature[] {
  if (!Array.isArray(names)) return [];
  return ALL_FEATURES.filter((f) => names.includes(f));
}
