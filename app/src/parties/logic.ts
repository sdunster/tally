import type { Party, PartyInput } from './types';

export function memberParty(id: string, name: string): Party {
  return { kind: 'MEMBER', id, name };
}

export function contactParty(id: string, name: string): Party {
  return { kind: 'CONTACT', id, name };
}

// Free text, trimmed; null when blank.
export function textParty(text: string): Party | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name ? { kind: 'TEXT', id: null, name } : null;
}

export function partyInput(p: Party): PartyInput {
  if (p.kind === 'MEMBER') return { personId: p.id! };
  if (p.kind === 'CONTACT') return { contactId: p.id! };
  return { text: p.name };
}

// Identifies a party within a list: members and contacts by ID, text by itself.
export function partyKey(p: Party): string {
  return p.kind === 'TEXT' ? `TEXT:${p.name}` : `${p.kind}:${p.id}`;
}

// Whether two lists name the same parties, in any order.
export function sameParties(a: Party[], b: Party[]): boolean {
  const keys = new Set(b.map(partyKey));
  return a.length === b.length && a.every((p) => keys.has(partyKey(p)));
}

// `list` with `p` added at the end, unless it's already there.
export function addParty(list: Party[], p: Party): Party[] {
  const key = partyKey(p);
  return list.some((q) => partyKey(q) === key) ? list : [...list, p];
}

export function removeParty(list: Party[], p: Party): Party[] {
  const key = partyKey(p);
  return list.filter((q) => partyKey(q) !== key);
}

// Whether `p` is the member with person ID `personId`.
export function isMember(p: Party, personId: string | null | undefined): boolean {
  return p.kind === 'MEMBER' && !!personId && p.id === personId;
}

// The parties whose names hold every word of `query`, ignoring case and accents, less the
// ones whose keys are in `exclude`. A blank query keeps them all.
export function searchParties(parties: Party[], query: string, exclude: readonly string[] = []): Party[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return parties.filter((p) => {
    if (exclude.includes(partyKey(p))) return false;
    const name = fold(p.name);
    return words.every((w) => name.includes(w));
  });
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
