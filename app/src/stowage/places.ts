import type { StowedItem, StowedPlace } from './types';

export const NOT_RECORDED = 'Location not recorded';

function placeText({ locker, shelf }: StowedPlace): string {
  if (!locker) return NOT_RECORDED;
  return shelf ? `${locker} (${shelf})` : locker;
}

// Where an item is, on one line: "Locker 2 & 6", "Cabin (Packout Organiser)".
export function placesText(places: StowedPlace[]): string {
  const texts = [...new Set(places.map(placeText))];
  if (!texts.length) return NOT_RECORDED;
  const numbered = texts.map((t) => /^Locker (\S+)$/i.exec(t)?.[1]);
  if (texts.length > 1 && numbered.every(Boolean)) return `Locker ${numbered.join(' & ')}`;
  return texts.join(' & ');
}

// How many there are altogether, or null when any of them isn't known.
export function totalQuantity(places: StowedPlace[]): number | null {
  if (!places.length) return null;
  return places.reduce<number | null>(
    (sum, { quantity }) => (sum == null || quantity == null ? null : sum + quantity),
    0,
  );
}

// An item where it is in one place. An item in two places is an entry in each.
export type Entry = { item: StowedItem; quantity: number | null };

export type PlaceGroup = { key: string; title: string; data: Entry[] };

// Numbers in order, so Locker 10 is after Locker 9.
const collator = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });

// Lockers come first, in order, then the rest of the vehicle, then what has no place.
function rank(locker: string | null): number {
  if (!locker) return 2;
  return /\d/.test(locker) ? 0 : 1;
}

// A vehicle's items by locker, then shelf, each by name.
export function byPlace(items: StowedItem[]): PlaceGroup[] {
  const groups = new Map<string, PlaceGroup & { place: Pick<StowedPlace, 'locker' | 'shelf'> }>();
  for (const item of items) {
    const places = item.places.length ? item.places : [{ locker: null, shelf: null, quantity: null }];
    for (const { locker, shelf, quantity } of places) {
      const key = JSON.stringify([locker, shelf]);
      let group = groups.get(key);
      if (!group) {
        const title = locker ? [locker, shelf].filter(Boolean).join(' · ') : NOT_RECORDED;
        group = { key, title, data: [], place: { locker, shelf } };
        groups.set(key, group);
      }
      group.data.push({ item, quantity });
    }
  }
  return [...groups.values()]
    .sort(
      ({ place: a }, { place: b }) =>
        rank(a.locker) - rank(b.locker) ||
        collator.compare(a.locker ?? '', b.locker ?? '') ||
        collator.compare(a.shelf ?? '', b.shelf ?? ''),
    )
    .map(({ key, title, data }) => ({
      key,
      title,
      data: data.sort((a, b) => collator.compare(a.item.name, b.item.name)),
    }));
}

// Whether every word of `search` is somewhere in what's known about an item.
export function matchesStowed(item: StowedItem, search: string): boolean {
  const text = [item.name, item.category, item.notes, ...item.places.flatMap((p) => [p.locker, p.shelf])]
    .join(' ')
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
