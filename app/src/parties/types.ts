// Who a task, reservation, on-call role or agenda topic names (its "parties"): one of the
// unit's members, one of the unit's own shared contacts, or free text such as "Council".
// Mirrors the API's `Party` and `PartyInput` (see api/src/graphql/parties.rs).

export type PartyKind = 'MEMBER' | 'CONTACT' | 'TEXT';

// `id` is the member's person ID or the contact's ID; null for text. `name` is the
// member's or contact's name, or the text.
export type Party = { kind: PartyKind; id: string | null; name: string };

// Exactly one of the three, as the API's `@oneOf` input wants.
export type PartyInput = { personId: string } | { contactId: string } | { text: string };

// The fields to ask for wherever the API returns a `Party`.
export const PARTY_FIELDS = 'kind id name';

// The longest free text the API takes.
export const MAX_PARTY_TEXT = 200;
