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
