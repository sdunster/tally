// Joining a unit: creating one, asking to join one, or scanning its join QR code. Mirrors
// the API's onboarding types (see api/src/join.rs). Timestamps are Unix seconds.

export type OnboardingPerson = { id: string; name: string };

// A request to join a unit that the user is still waiting on.
export type JoinRequest = { locationId: string; locationName: string; createdAt: number };

// One organisation the user can start in: their email is accepted there, or they already
// have a person there. `person` is null until they have given a name.
export type OnboardingInstance = {
  instance: { id: string; name: string; joinInstructions: string | null };
  person: OnboardingPerson | null;
  joinRequests: JoinRequest[];
};

// A unit of an instance, as someone choosing one to join sees it.
export type InstanceLocation = {
  id: string;
  name: string;
  viewerIsMember: boolean;
  viewerHasRequested: boolean;
};

// What a join code is for. Null from the API when the code is unknown or has expired.
export type JoinCodePreview = {
  locationName: string;
  instanceName: string;
  joinInstructions: string | null;
  expiresAt: number;
};

export type JoinApi = {
  // One entry per instance the user can onboard to, by name.
  onboarding(): Promise<OnboardingInstance[]>;
  createPerson(instanceId: string, name: string): Promise<OnboardingPerson>;
  // Makes a unit the user is the Admin of. The API allows a few a day.
  createLocation(instanceId: string, name: string): Promise<{ id: string; name: string }>;
  instanceLocations(instanceId: string): Promise<InstanceLocation[]>;
  requestToJoin(locationId: string): Promise<JoinRequest>;
  cancelRequest(locationId: string): Promise<void>;
  joinCodePreview(token: string): Promise<JoinCodePreview | null>;
  joinWithCode(token: string): Promise<{ id: string; name: string }>;
};
