// A device the member is signed in to Tally on, as SESLogin's `TallyViewer.signIns`
// lists it: one per sign-in. Timestamps are Unix seconds.
export type SignIn = {
  id: string;
  clientName: string;
  createdAt: number;
  // Null if it hasn't been used since signing in.
  lastUsedAt: number | null;
  // When it signs out by itself if not used again.
  refreshExpiresAt: number;
  // This device.
  isCurrent: boolean;
};

export type SignInsApi = {
  // This device first, then most recently used.
  list(): Promise<SignIn[]>;
  // Sign that device out: it can't refresh, and its access token stops working.
  revoke(id: string): Promise<void>;
};

// What a row says under its title, e.g. "Signed in 3 Nov 2026 · Last active 4 Nov 2026".
export function signInDetail(s: SignIn, format: (unixSeconds: number) => string = formatDate): string {
  const signedIn = `Signed in ${format(s.createdAt)}`;
  if (s.isCurrent) return signedIn;
  return s.lastUsedAt ? `${signedIn} · Last active ${format(s.lastUsedAt)}` : signedIn;
}

function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
