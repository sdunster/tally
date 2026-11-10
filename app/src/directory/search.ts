import type { DirectoryUnit } from './types';

// Whether a unit matches what's typed in the search box: its name or its code, ignoring
// case, accents and punctuation, so "kuring" finds Ku-ring-gai. Every word must match.
export function matchesUnit(unit: Pick<DirectoryUnit, 'name' | 'code'>, query: string): boolean {
  const words = normalise(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const name = normalise(unit.name);
  const squashed = name.replace(/ /g, '');
  const code = unit.code?.toLowerCase();
  return words.every((w) => name.includes(w) || squashed.includes(w) || code === w);
}

function normalise(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
