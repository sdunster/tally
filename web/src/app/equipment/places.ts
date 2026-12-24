/** Where things are stowed on a vehicle, shown as the app shows it. */

export interface Place {
  /** As the vehicle labels it: "Locker 6", "Cabin". Null when it isn't recorded. */
  readonly locker?: string | null;
  /** The shelf, or the box or bag inside the locker. */
  readonly shelf?: string | null;
  /** Null when it isn't known. */
  readonly quantity?: number | null;
}

export interface Stowed {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly notes: string;
  readonly places: readonly Place[];
}

export const NOT_RECORDED = "Location not recorded";

/** Where an item is, on one line: "Locker 2 & 6", "Cabin (Packout Organiser)". */
export function placesText(places: readonly Place[]): string {
  const texts = [
    ...new Set(
      places.map(({ locker, shelf }) =>
        !locker ? NOT_RECORDED : shelf ? `${locker} (${shelf})` : locker,
      ),
    ),
  ];
  if (texts.length === 0) return NOT_RECORDED;
  const numbered = texts.map((t) => /^Locker (\S+)$/i.exec(t)?.[1]);
  return texts.length > 1 && numbered.every(Boolean)
    ? `Locker ${numbered.join(" & ")}`
    : texts.join(" & ");
}

export interface PlaceGroup<T> {
  readonly key: string;
  readonly title: string;
  /** An item in two places is an entry in each. */
  readonly entries: { readonly item: T; readonly quantity: number | null }[];
}

// Numbers in order, so Locker 10 is after Locker 9.
const collator = new Intl.Collator("en-AU", {
  numeric: true,
  sensitivity: "base",
});

/** Lockers first, then the rest of the vehicle, then what has no place. */
function rank(locker: string | null): number {
  if (!locker) return 2;
  return /\d/.test(locker) ? 0 : 1;
}

/** A vehicle's items by locker, then shelf, each by name. */
export function byPlace<T extends Stowed>(
  items: readonly T[],
): PlaceGroup<T>[] {
  const groups = new Map<
    string,
    PlaceGroup<T> & { locker: string | null; shelf: string | null }
  >();
  for (const item of items)
    for (const place of item.places.length > 0 ? item.places : [{} as Place]) {
      const locker = place.locker ?? null;
      const shelf = place.shelf ?? null;
      const key = JSON.stringify([locker, shelf]);
      let group = groups.get(key);
      if (!group) {
        const title = locker
          ? [locker, shelf].filter(Boolean).join(" · ")
          : NOT_RECORDED;
        group = { key, title, entries: [], locker, shelf };
        groups.set(key, group);
      }
      group.entries.push({ item, quantity: place.quantity ?? null });
    }
  for (const { entries } of groups.values())
    entries.sort((a, b) => collator.compare(a.item.name, b.item.name));
  return [...groups.values()].sort(
    (a, b) =>
      rank(a.locker) - rank(b.locker) ||
      collator.compare(a.locker ?? "", b.locker ?? "") ||
      collator.compare(a.shelf ?? "", b.shelf ?? ""),
  );
}

/** Whether every word of `search` is somewhere in what is known about an item. */
export function matchesStowed(item: Stowed, search: string): boolean {
  const text = [
    item.name,
    item.category,
    item.notes,
    ...item.places.flatMap((p) => [p.locker, p.shelf]),
  ]
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** A category as words: the vehicles' lists have them in capitals. */
export function categoryLabel(category: string): string {
  const name = category.trim().toLowerCase();
  return name.charAt(0).toUpperCase() + name.slice(1);
}
