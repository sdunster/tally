import type { BadgeTone } from '@/components/Badges';

import type { DirectoryAccreditation } from './types';

// The rescues shown on the units list, in the order they're shown, with the directory's
// names for each (matched ignoring case) and how it's coloured, as in the contacts list.
const SHORT: { abbr: string; types: string[]; tone?: BadgeTone }[] = [
  { abbr: 'FRIW', types: ['Flood Rescue in Water'], tone: 'flood' },
  { abbr: 'FROW', types: ['Flood Rescue on Water'], tone: 'flood' },
  { abbr: 'GLR', types: ['GLR', 'General Land Rescue'], tone: 'rescue' },
  { abbr: 'CFR', types: ['CFR', 'Community First Responder'], tone: 'rescue' },
  { abbr: 'RCR', types: ['Road Crash Rescue'], tone: 'rescue' },
  { abbr: 'VR', types: ['Vertical Rescue'], tone: 'rescue' },
  { abbr: 'LAR', types: ['Large Animal Rescue'], tone: 'rescue' },
];

export type ShortAccreditation = { abbr: string; type: string; tone?: BadgeTone };

const normalise = (s: string | undefined) => (s ?? '').trim().toLowerCase();

// The unit's available accreditations, abbreviated, in display order. Others (and any
// status but "Available") are left out. Road Crash Rescue is dropped when the unit has
// GLR, which includes it.
export function shortAccreditations(accreditations: DirectoryAccreditation[] | undefined): ShortAccreditation[] {
  const available = new Map(
    (accreditations ?? []).filter((a) => normalise(a.status) === 'available').map((a) => [normalise(a.type), a.type]),
  );
  const shown: ShortAccreditation[] = [];
  for (const { abbr, types, tone } of SHORT) {
    const type = types.map((t) => available.get(t.toLowerCase())).find(Boolean);
    if (type) shown.push({ abbr, type, tone });
  }
  return shown.some((a) => a.abbr === 'GLR') ? shown.filter((a) => a.abbr !== 'RCR') : shown;
}
