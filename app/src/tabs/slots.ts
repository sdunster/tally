// Chooses the apps in the tab bar's slots, after Feed and before More. Each slot holds an
// app the user pinned there or one filled automatically from how often apps are opened.
// Automatic slots change slowly on purpose: tabs that shuffle break muscle memory.

export type Slot = { app: string; pinned: boolean };

// How often each app has been opened recently: a score that halves every HALF_LIFE.
export type Usage = Record<string, { score: number; at: number }>;

const DAY = 24 * 60 * 60 * 1000;
export const HALF_LIFE = 10 * DAY;
// Opening an app again within this long counts as the same visit, so flicking between
// tabs doesn't outweigh opening an app from More.
export const VISIT_WINDOW = 30 * 60 * 1000;
// An app needs about this many recent visits before it can claim an automatic slot...
export const MIN_SCORE = 3;
// ...and has to be used this much more than the app it replaces.
export const SWAP_RATIO = 1.5;

// A new user's tabs, in order, used until there's usage to go on. With fewer slots, the
// first ones.
export const DEFAULT_APPS = ['signin', 'contacts', 'map', 'equipment'];

// Five tabs is the most iOS shows before adding its own "More", and the most Material's
// bottom navigation allows. Wider iPad and web windows have room for one more, and without
// the Feed tab there's room for another app.
export function slotCount(os: string, width: number, feed: boolean): number {
  const count = os !== 'android' && width >= 768 ? 4 : 3;
  return feed ? count : count + 1;
}

export function scoreAt(usage: Usage, app: string, now: number): number {
  const entry = usage[app];
  if (!entry) return 0;
  return entry.score * 0.5 ** ((now - entry.at) / HALF_LIFE);
}

// Returns the app's new usage entry, or null when this is still the last visit.
export function visit(
  entry: Usage[string] | undefined,
  lastVisit: number | undefined,
  now: number,
): Usage[string] | null {
  if (lastVisit !== undefined && now - lastVisit < VISIT_WINDOW) return null;
  const score = entry ? entry.score * 0.5 ** ((now - entry.at) / HALF_LIFE) : 0;
  return { score: score + 1, at: now };
}

type Options = {
  slots: Slot[];
  count: number;
  // Apps that can be in the tab bar, in the order to fall back on.
  eligible: string[];
  usage: Usage;
  now: number;
  // The app on screen, which mustn't be taken away from under the user.
  keep?: string;
  // Whether an automatic slot may go to an app that's being used more.
  swap: boolean;
};

export function nextSlots({ slots, count, eligible, usage, now, keep, swap }: Options): Slot[] {
  const score = (app: string) => scoreAt(usage, app, now);
  const seen = new Set<string>();
  let next = slots.filter((slot) => {
    if (!eligible.includes(slot.app) || seen.has(slot.app)) return false;
    seen.add(slot.app);
    return true;
  });

  // Too many (the window got narrower): drop the least used automatic slots, then pins
  // from the end.
  while (next.length > count) {
    const auto = next.filter((slot) => !slot.pinned && slot.app !== keep);
    const drop = auto.length ? weakest(auto, score) : next[next.length - 1];
    next = next.filter((slot) => slot !== drop);
  }

  // Too few: add the most used apps, falling back on the defaults and then the
  // registry's order.
  const candidates = eligible
    .filter((app) => !next.some((slot) => slot.app === app))
    .sort((a, b) => score(b) - score(a) || fallbackRank(a, eligible) - fallbackRank(b, eligible));
  while (next.length < count && candidates.length) {
    next = [...next, { app: candidates.shift()!, pinned: false }];
  }

  if (swap && candidates.length) {
    const auto = next.filter((slot) => !slot.pinned && slot.app !== keep);
    const challenger = candidates[0];
    if (auto.length) {
      const out = weakest(auto, score);
      if (score(challenger) >= MIN_SCORE && score(challenger) > score(out.app) * SWAP_RATIO) {
        next = next.map((slot) => (slot === out ? { app: challenger, pinned: false } : slot));
      }
    }
  }

  return next;
}

// Puts an app back in the tab bar, in place of the least used automatic tab, so the other
// tabs stay where they are. With every slot pinned, nothing changes.
export function restore(slots: Slot[], app: string, usage: Usage, now: number): Slot[] {
  const auto = slots.filter((slot) => !slot.pinned);
  if (!auto.length || slots.some((slot) => slot.app === app)) return slots;
  const out = weakest(auto, (id) => scoreAt(usage, id, now));
  return slots.map((slot) => (slot === out ? { app, pinned: false } : slot));
}

function weakest(slots: Slot[], score: (app: string) => number): Slot {
  // Ties go to the later slot, so the first tabs are the steadiest.
  return slots.reduce((min, slot) => (score(slot.app) <= score(min.app) ? slot : min));
}

function fallbackRank(app: string, eligible: string[]): number {
  const i = DEFAULT_APPS.indexOf(app);
  return i >= 0 ? i : DEFAULT_APPS.length + eligible.indexOf(app);
}

export function sameSlots(a: Slot[], b: Slot[]): boolean {
  return a.length === b.length && a.every((slot, i) => slot.app === b[i].app && slot.pinned === b[i].pinned);
}

// Pins an app, into its own slot if it's already in the tab bar, otherwise into the least
// used automatic slot. Returns null when every slot is pinned.
export function pin(slots: Slot[], app: string, usage: Usage, now: number): Slot[] | null {
  if (slots.some((slot) => slot.app === app)) {
    return slots.map((slot) => (slot.app === app ? { app, pinned: true } : slot));
  }
  const auto = slots.filter((slot) => !slot.pinned);
  if (!auto.length) return null;
  const out = weakest(auto, (a) => scoreAt(usage, a, now));
  return slots.map((slot) => (slot === out ? { app, pinned: true } : slot));
}
