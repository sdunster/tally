// A passkey that signs the member in to Tally, as SESLogin's `TallyViewer.passkeys`
// lists it. Timestamps are Unix seconds.
export type Passkey = {
  id: string;
  name: string;
  createdAt: number;
  // Null until it has been used to sign in.
  lastUsedAt: number | null;
  // The passkey of the SESLogin user signed in alongside the member, so it also signs
  // in to the SESLogin site. False for the member's own, which is for Tally only.
  signsInToSeslogin: boolean;
};

export type PasskeysApi = {
  // Most recently added first.
  list(): Promise<Passkey[]>;
  rename(id: string, name: string): Promise<Passkey>;
  remove(id: string): Promise<void>;
  // Save a new passkey on this device: SESLogin's page does it in the browser, since a
  // passkey belongs to its site. 'saved', or 'cancelled' if the browser was closed first.
  add(): Promise<'saved' | 'cancelled'>;
};

// What a passkey row says under its name, e.g. "Added 3 Nov 2026 · Last used 4 Nov 2026".
export function passkeyDetail(p: Passkey, format: (unixSeconds: number) => string = formatDate): string {
  const added = `Added ${format(p.createdAt)}`;
  return p.lastUsedAt ? `${added} · Last used ${format(p.lastUsedAt)}` : `${added} · Never used`;
}

function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// SESLogin's page that saves a passkey with a setup ticket, then returns to the app at its
// OAuth redirect with `passkey=saved`. It is opened on the site Tally signs in to, with the
// ticket in the fragment, which never reaches a server.
export function addPasskeyUrl(issuer: string, ticket: string): string {
  const url = new URL(issuer);
  url.pathname = '/tally/passkey';
  url.search = '';
  url.hash = ticket;
  return url.toString();
}
