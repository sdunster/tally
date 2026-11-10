import type { DirectoryAddress } from './types';

// An address on one line: the directory's own `formatted` when it has one, else the parts
// it does have. Null when there's nothing to show.
export function formatAddress(a: DirectoryAddress | undefined): string | null {
  if (!a) return null;
  if (a.formatted?.trim()) return a.formatted.trim();
  const place = [a.suburb, a.state, a.postcode].filter(Boolean).join(' ');
  return [a.line1, a.line2, place].filter(Boolean).join(', ') || null;
}
