import {
  HALF_LIFE,
  nextSlots,
  pin,
  restore,
  scoreAt,
  slotCount,
  visit,
  VISIT_WINDOW,
  type Slot,
  type Usage,
} from '../slots';

const NOW = 1_800_000_000_000;
const ELIGIBLE = ['signin', 'contacts', 'tasks', 'calendar', 'map', 'notes'];
const auto = (...apps: string[]): Slot[] => apps.map((app) => ({ app, pinned: false }));
const used = (counts: Record<string, number>): Usage =>
  Object.fromEntries(Object.entries(counts).map(([app, score]) => [app, { score, at: NOW }]));

describe('slotCount', () => {
  it('leaves room for Feed and More within five tabs on phones', () => {
    expect(slotCount('ios', 390, true)).toBe(3);
    expect(slotCount('android', 412, true)).toBe(3);
  });

  it('adds a slot on wide iPad and web windows, but not Android', () => {
    expect(slotCount('ios', 1024, true)).toBe(4);
    expect(slotCount('web', 1280, true)).toBe(4);
    expect(slotCount('android', 1280, true)).toBe(3);
  });

  it('gives the Feed’s slot to another app when the Feed is hidden', () => {
    expect(slotCount('ios', 390, false)).toBe(4);
    expect(slotCount('android', 412, false)).toBe(4);
    expect(slotCount('ios', 1024, false)).toBe(5);
  });
});

describe('visit', () => {
  it('counts a visit and decays earlier ones', () => {
    expect(visit(undefined, undefined, NOW)).toEqual({ score: 1, at: NOW });
    expect(visit({ score: 4, at: NOW - HALF_LIFE }, NOW - HALF_LIFE, NOW)).toEqual({ score: 3, at: NOW });
  });

  it('treats reopening within the window as the same visit', () => {
    expect(visit({ score: 1, at: NOW }, NOW, NOW + VISIT_WINDOW - 1)).toBeNull();
    expect(visit({ score: 1, at: NOW }, NOW, NOW + VISIT_WINDOW)).not.toBeNull();
  });
});

describe('scoreAt', () => {
  it('halves every half-life', () => {
    expect(scoreAt({ map: { score: 8, at: NOW } }, 'map', NOW + 2 * HALF_LIFE)).toBe(2);
    expect(scoreAt({}, 'map', NOW)).toBe(0);
  });
});

describe('nextSlots', () => {
  const base = { eligible: ELIGIBLE, now: NOW, swap: true };

  it('starts with the default tabs, in order, when nothing has been used', () => {
    const eligible = [...ELIGIBLE, 'equipment'];
    expect(nextSlots({ ...base, eligible, slots: [], count: 4, usage: {} })).toEqual(
      auto('signin', 'contacts', 'map', 'equipment'),
    );
    expect(nextSlots({ ...base, eligible, slots: [], count: 3, usage: {} })).toEqual(auto('signin', 'contacts', 'map'));
  });

  it('fills extra slots with the most used apps', () => {
    expect(
      nextSlots({ ...base, slots: auto('signin', 'contacts', 'tasks'), count: 4, usage: used({ notes: 2 }) }),
    ).toEqual(auto('signin', 'contacts', 'tasks', 'notes'));
  });

  it('starts with the most used apps when there is usage', () => {
    expect(nextSlots({ ...base, slots: [], count: 3, usage: used({ map: 5, tasks: 2 }) })).toEqual(
      auto('map', 'tasks', 'signin'),
    );
  });

  it('swaps the least used automatic slot, in place, for a much more used app', () => {
    const usage = used({ signin: 4, contacts: 1, tasks: 3, calendar: 5 });
    expect(nextSlots({ ...base, slots: auto('signin', 'contacts', 'tasks'), count: 3, usage })).toEqual(
      auto('signin', 'calendar', 'tasks'),
    );
  });

  it('swaps at most one slot at a time', () => {
    const usage = used({ calendar: 9, map: 8 });
    expect(nextSlots({ ...base, slots: auto('signin', 'contacts', 'tasks'), count: 3, usage })).toEqual(
      auto('signin', 'contacts', 'calendar'),
    );
  });

  it("doesn't swap for a few visits or a small lead", () => {
    const slots = auto('signin', 'contacts', 'tasks');
    expect(nextSlots({ ...base, slots, count: 3, usage: used({ calendar: 2 }) })).toEqual(slots);
    expect(
      nextSlots({ ...base, slots, count: 3, usage: used({ signin: 5, contacts: 4, tasks: 4, calendar: 5 }) }),
    ).toEqual(slots);
  });

  it("doesn't swap when told not to", () => {
    const slots = auto('signin', 'contacts', 'tasks');
    expect(nextSlots({ ...base, slots, count: 3, usage: used({ calendar: 9 }), swap: false })).toEqual(slots);
  });

  it('never replaces pinned slots or the app on screen', () => {
    const slots: Slot[] = [
      { app: 'signin', pinned: true },
      { app: 'contacts', pinned: false },
      { app: 'tasks', pinned: true },
    ];
    expect(nextSlots({ ...base, slots, count: 3, usage: used({ calendar: 9 }), keep: 'contacts' })).toEqual(slots);
    expect(nextSlots({ ...base, slots, count: 3, usage: used({ calendar: 9 }) })[1]).toEqual({
      app: 'calendar',
      pinned: false,
    });
  });

  it('drops the least used automatic slots first when there are fewer slots', () => {
    const slots: Slot[] = [
      { app: 'notes', pinned: true },
      { app: 'map', pinned: false },
      { app: 'calendar', pinned: false },
      { app: 'tasks', pinned: true },
    ];
    expect(nextSlots({ ...base, slots, count: 3, usage: used({ map: 2, calendar: 1 }) })).toEqual([
      { app: 'notes', pinned: true },
      { app: 'map', pinned: false },
      { app: 'tasks', pinned: true },
    ]);
  });

  it('removes apps that are no longer available', () => {
    expect(nextSlots({ ...base, slots: auto('gone', 'contacts', 'tasks'), count: 3, usage: {} })).toEqual(
      auto('contacts', 'tasks', 'signin'),
    );
  });
});

describe('restore', () => {
  it('puts an app back in place of the least used automatic tab', () => {
    const slots = auto('contacts', 'map', 'equipment', 'tasks');
    expect(restore(slots, 'signin', {}, NOW)).toEqual(auto('contacts', 'map', 'equipment', 'signin'));
    expect(restore(slots, 'signin', used({ contacts: 3, equipment: 2, tasks: 5 }), NOW)).toEqual(
      auto('contacts', 'signin', 'equipment', 'tasks'),
    );
  });

  it('leaves pinned tabs, and a bar that already has the app', () => {
    const pinned = ['contacts', 'map'].map((app) => ({ app, pinned: true }));
    expect(restore(pinned, 'signin', {}, NOW)).toEqual(pinned);
    expect(restore([...pinned, ...auto('tasks')], 'signin', {}, NOW)).toEqual([...pinned, ...auto('signin')]);
    expect(restore(auto('signin', 'map'), 'signin', {}, NOW)).toEqual(auto('signin', 'map'));
  });
});

describe('pin', () => {
  it('pins an app already in the tab bar where it is', () => {
    expect(pin(auto('signin', 'contacts', 'tasks'), 'contacts', {}, NOW)).toEqual([
      { app: 'signin', pinned: false },
      { app: 'contacts', pinned: true },
      { app: 'tasks', pinned: false },
    ]);
  });

  it('replaces the least used automatic slot', () => {
    expect(pin(auto('signin', 'contacts', 'tasks'), 'map', used({ signin: 2, contacts: 1, tasks: 3 }), NOW)).toEqual([
      { app: 'signin', pinned: false },
      { app: 'map', pinned: true },
      { app: 'tasks', pinned: false },
    ]);
  });

  it('refuses when every slot is pinned', () => {
    const slots = ['signin', 'contacts', 'tasks'].map((app) => ({ app, pinned: true }));
    expect(pin(slots, 'map', {}, NOW)).toBeNull();
  });
});
