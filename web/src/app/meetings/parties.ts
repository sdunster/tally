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

/** The choice of no one, where that is one. Only for menus: nobody is otherwise null. */
export const NOBODY: Party = { kind: "NOBODY", id: null, name: "Nobody" };

/**
 * Whose a topic is, as the API's arguments. Whoever is signed in has no ID here, and is
 * who the API makes a new topic's presenter when it is told nothing.
 */
export function presenterInput(
  owner: Party | null,
): { presenterParty?: PartyInput } | { noPresenter: true } {
  if (owner === null) return { noPresenter: true };
  if (owner.kind === "MEMBER" && !owner.id) return {};
  return { presenterParty: partyInput(owner) };
}

export function partyKey(p: Party): string {
  return `${p.kind}:${p.id || p.name}`;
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
