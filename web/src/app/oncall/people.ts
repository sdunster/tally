import { hasParty, partyKey, type Party } from "../meetings/parties";

/** The API's limit on everyone in a role besides its primary. */
export const MAX_SECONDARIES = 20;

/**
 * Who is in a role: its primary, the first to contact, and everyone else. A role with
 * anyone in it needs a primary, so one is missing only until it is chosen, or because the
 * member who was it has been deleted.
 */
export interface People {
  readonly primary: Party | null;
  readonly secondaries: readonly Party[];
}

const without = (list: readonly Party[], p: Party) =>
  list.filter((q) => partyKey(q) !== partyKey(p));

export const samePerson = (a: Party | null, b: Party | null) =>
  a === b || (!!a && !!b && partyKey(a) === partyKey(b));

export function everyone({ primary, secondaries }: People): Party[] {
  return primary ? [primary, ...secondaries] : [...secondaries];
}

/** With someone else too, as the primary if there isn't one. */
export function add(people: People, p: Party): People {
  if (!people.primary)
    return { primary: p, secondaries: without(people.secondaries, p) };
  if (hasParty(everyone(people), p)) return people;
  return { ...people, secondaries: [...people.secondaries, p] };
}

/** Without someone. The first of the others takes over from a primary. */
export function remove(people: People, p: Party): People {
  if (!samePerson(people.primary, p))
    return { ...people, secondaries: without(people.secondaries, p) };
  const [next = null, ...rest] = people.secondaries;
  return { primary: next, secondaries: rest };
}

/**
 * Takes `old` off and puts `next` in their place. Someone already in the role isn't in it
 * twice: a secondary moves up to be primary, and the primary stays that.
 */
export function swap(people: People, old: Party, next: Party): People {
  if (samePerson(old, next)) return people;
  const { primary, secondaries } = people;
  if (samePerson(primary, old))
    return { primary: next, secondaries: without(secondaries, next) };
  if (samePerson(primary, next)) return remove(people, old);
  return {
    primary,
    secondaries: without(secondaries, next).map((p) =>
      samePerson(p, old) ? next : p,
    ),
  };
}

/** Makes a secondary the primary, who becomes a secondary. */
export function makePrimary({ primary, secondaries }: People, p: Party) {
  return {
    primary: p,
    secondaries: [...(primary ? [primary] : []), ...without(secondaries, p)],
  };
}

/** Whether they are the same people in the same positions; secondaries have no order. */
export function samePeople(a: People, b: People): boolean {
  return (
    samePerson(a.primary, b.primary) &&
    a.secondaries.length === b.secondaries.length &&
    a.secondaries.every((p) => hasParty(b.secondaries, p))
  );
}
