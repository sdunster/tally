import type { Member, Role } from './types';

export function roleLabel(role: Role): string {
  return role === 'ADMIN' ? 'Admin' : 'Member';
}

// The role a tap on a member's role switches them to.
export function otherRole(role: Role): Role {
  return role === 'ADMIN' ? 'MEMBER' : 'ADMIN';
}

// Admins first, then by name.
export function sortMembers(members: Member[]): Member[] {
  return [...members].sort(
    (a, b) => Number(b.role === 'ADMIN') - Number(a.role === 'ADMIN') || a.name.localeCompare(b.name),
  );
}

// "1 person is waiting", "3 people are waiting".
export function requestsSummary(count: number): string {
  return count === 1 ? '1 person is waiting' : `${count} people are waiting`;
}

// Whether the text looks like an email address; the server checks properly.
export function looksLikeEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
}

// A unit member as a person to put on a task, role or reservation. The halves split the
// name as the API's `Person` does: the first word, then the rest.
export function memberPerson(member: Pick<Member, 'personId' | 'name'>): {
  id: string;
  firstName: string;
  lastName: string;
} {
  const name = member.name.trim();
  const space = name.search(/\s/);
  return space < 0
    ? { id: member.personId, firstName: name, lastName: '' }
    : { id: member.personId, firstName: name.slice(0, space), lastName: name.slice(space).trim() };
}

// The members whose names hold every word of `query`, ignoring case and accents, less the
// ones in `exclude`. A blank query keeps them all.
export function searchMembers<M extends Pick<Member, 'personId' | 'name'>>(
  members: M[],
  query: string,
  exclude: readonly string[] = [],
): M[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return members.filter((m) => {
    if (exclude.includes(m.personId)) return false;
    const name = fold(m.name);
    return words.every((w) => name.includes(w));
  });
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
