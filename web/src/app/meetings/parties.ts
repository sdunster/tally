/** Who a task, role, reservation or topic names: see `Party` in the API. */
export interface Party {
  readonly kind: string;
  readonly id?: string | null;
  readonly name: string;
}

/** The API's `PartyInput`, which takes exactly one of them. */
export type PartyInput =
  | { personId: string; contactId?: never; text?: never }
  | { contactId: string; personId?: never; text?: never }
  | { text: string; personId?: never; contactId?: never };

export function partyInput(p: Party): PartyInput {
  if (p.kind === "MEMBER" && p.id) return { personId: p.id };
  if (p.kind === "CONTACT" && p.id) return { contactId: p.id };
  return { text: p.name };
}

export function partyKey(p: Party): string {
  return p.id ? `${p.kind}:${p.id}` : `TEXT:${p.name}`;
}

export function hasParty(list: readonly Party[], p: Party): boolean {
  return list.some((q) => partyKey(q) === partyKey(p));
}

export function toggleParty(list: readonly Party[], p: Party): Party[] {
  return hasParty(list, p)
    ? list.filter((q) => partyKey(q) !== partyKey(p))
    : [...list, p];
}

export function partyNames(list: readonly Party[]): string {
  return list.map((p) => p.name).join(", ");
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Whether `text` has every word of `query`, whatever the case or accents. */
export function matches(text: string, query: string): boolean {
  const folded = fold(text);
  return fold(query)
    .split(/\s+/)
    .every((word) => folded.includes(word));
}
