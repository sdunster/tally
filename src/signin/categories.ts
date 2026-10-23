import type { QuickPick, SignInCategory } from './types';

// The picker follows the kiosk: categories grouped under their `groupName`, each shown by
// its short name and icon.

const MAX_RECENT = 6;

export type CategorySection = { title: string | null; data: SignInCategory[] };

// What a member can pick. If any category has a group, only grouped ones are offered,
// as on the kiosk. If none do (SESLogin hasn't filled the groups in yet), every enabled
// category is offered in one flat list.
export function selectableCategories(all: SignInCategory[]): { categories: SignInCategory[]; flat: boolean } {
  const enabled = all.filter((c) => c.enabled);
  const grouped = enabled.filter((c) => c.groupName);
  return grouped.length > 0 ? { categories: grouped, flat: false } : { categories: enabled, flat: true };
}

export function categoryLabel(c: SignInCategory): string {
  return c.shortName?.trim() || c.name;
}

// Lower case with accents removed, so "cafe" finds "Café".
function normalise(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Matches the short name, name or group.
export function matchesQuery(c: SignInCategory, query: string): boolean {
  const q = normalise(query.trim());
  if (!q) return true;
  return [c.shortName, c.name, c.groupName].some((field) => field != null && normalise(field).includes(q));
}

export function sectionsFor(categories: SignInCategory[], flat: boolean): CategorySection[] {
  if (flat) {
    if (categories.length === 0) return [];
    return [{ title: null, data: [...categories].sort((a, b) => a.name.localeCompare(b.name)) }];
  }
  const groups = new Map<string, SignInCategory[]>();
  for (const c of categories) {
    const group = c.groupName ?? '';
    groups.set(group, [...(groups.get(group) ?? []), c]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([title, data]) => ({
      title,
      data: data.sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b))),
    }));
}

// The member's own recent categories first, then the unit's, without repeats. Only
// categories the picker offers appear.
export function recentCategories(quickPick: QuickPick | null, selectable: SignInCategory[]): SignInCategory[] {
  if (!quickPick) return [];
  const offered = new Set(selectable.map((c) => c.id));
  const seen = new Set<string>();
  const recent: SignInCategory[] = [];
  for (const { category } of [...quickPick.personCategories, ...quickPick.locationCategories]) {
    if (!category.enabled || !offered.has(category.id) || seen.has(category.id)) continue;
    seen.add(category.id);
    recent.push(category);
    if (recent.length === MAX_RECENT) break;
  }
  return recent;
}
