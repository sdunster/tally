// The signed-in person, as Tally shows them. `id` is their person ID; `email` is the email
// they sign in with.
export type User = {
  id?: string;
  name: string;
  givenName?: string;
  email?: string;
};
