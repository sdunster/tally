import { categoryInfo } from '../categories';
import { byPlace, matchesStowed, placesText, totalQuantity } from '../places';
import type { StowedItem, StowedPlace } from '../types';

const place = (locker: string | null, quantity: number | null = 1, shelf: string | null = null): StowedPlace => ({
  locker,
  shelf,
  quantity,
});
const item = (name: string, places: StowedPlace[], extra: Partial<StowedItem> = {}): StowedItem => ({
  id: name,
  locationId: 'L1',
  vehicleId: 'v1',
  name,
  category: 'HAND TOOLS',
  notes: '',
  places,
  equipmentId: null,
  version: 1,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

it('says where an item is on one line', () => {
  expect(placesText([place('Locker 6')])).toBe('Locker 6');
  expect(placesText([place('Locker 2'), place('Locker 10')])).toBe('Locker 2 & 10');
  expect(placesText([place('Locker 2'), place('Cabin')])).toBe('Locker 2 & Cabin');
  expect(placesText([place('Cabin', 1, 'Packout Organiser')])).toBe('Cabin (Packout Organiser)');
  expect(placesText([])).toBe('Location not recorded');
  expect(placesText([place(null)])).toBe('Location not recorded');
});

it('adds up a quantity only when all of it is known', () => {
  expect(totalQuantity([place('Locker 2', 3), place('Locker 6', 2)])).toBe(5);
  expect(totalQuantity([place('Locker 2', 3), place('Locker 6', null)])).toBeNull();
  expect(totalQuantity([])).toBeNull();
});

it('groups by locker in order, then shelf', () => {
  const groups = byPlace([
    item('Torch', [place('Cabin')]),
    item('Screws', [place('Cabin', 1, 'Organiser')]),
    item('Bars', []),
    item('Saw', [place('Locker 10')]),
    item('Blanket', [place('Locker 10', 2), place('Locker 2', 3)]),
  ]);
  expect(groups.map((g) => [g.title, g.data.map((e) => `${e.item.name} ${e.quantity}`)])).toEqual([
    ['Locker 2', ['Blanket 3']],
    ['Locker 10', ['Blanket 2', 'Saw 1']],
    ['Cabin', ['Torch 1']],
    ['Cabin · Organiser', ['Screws 1']],
    ['Location not recorded', ['Bars null']],
  ]);
});

it('filters by every word, in any of its text', () => {
  const saw = item('SAW CUT OFF', [place('Locker 10', 1, 'Top')], { notes: 'Needs fuel' });
  expect(matchesStowed(saw, '')).toBe(true);
  expect(matchesStowed(saw, 'locker 10 saw')).toBe(true);
  expect(matchesStowed(saw, 'fuel top tools')).toBe(true);
  expect(matchesStowed(saw, 'saw cabin')).toBe(false);
});

it('has an icon for a category it doesn’t know', () => {
  expect(categoryInfo('ANIMAL RESCUE')).toEqual({ label: 'Animal rescue', icon: 'paw-outline' });
  expect(categoryInfo('Drones').icon).toBe('cube-outline');
});
