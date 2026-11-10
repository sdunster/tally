// The signed-in member, as Tally shows them. `id` is their SESLogin person ID; `email`
// is the email of the SESLogin user signed in alongside them, if any.
export type User = {
  id?: string;
  name: string;
  givenName?: string;
  email?: string;
};
