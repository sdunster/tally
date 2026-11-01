import type { BadgeTone } from '@/components/Badges';

import type { CapabilityTag } from './types';

// The SES capability tags shown in the contacts list: SES's code for each (the tag's
// `name`), its full name (the tag's `description`) and how it's shown. Either is matched,
// ignoring case and spacing. The codes don't always match the abbreviation: SES's "FO"
// is Field Operator Foundations.
// prettier-ignore
const TAGS: [code: string, full: string, abbr: string][] = [
  ['JR', 'Job Ready', 'JR'],
  ['FO', 'Field Operator Foundations', 'FOF'],
  ['FIELD-ACC', 'Field Operator', 'FO'],
  ['FTL-ACC', 'Field Team leader', 'FTL'],
  ['SWDG-ACC', 'Storm and Water Damage (Ground) Operator', 'SWDG'],
  ['SWDH-ACC', 'Storm and Water Damage (Heights) Operator', 'SWDH'],
  ['CL1-ACC', 'Chainsaw Level 1 (Cross cut) Operator', 'CL1'],
  ['CL2-ACC', 'Chainsaw Level 2 (Felling) Operator', 'CL2'],
  ['FRL1-ACC', 'Land based Flood Rescue Operator (FRL1)', 'FRL1'],
  ['BOAT-ACC', 'Boat Operator', 'BOAT'],
  ['FRL2-ACC', 'On Water Flood Rescue Operator (FRL2)', 'FRL2'],
  ['FRL3-ACC', 'In Water Flood Rescue Operator (FRL3)', 'FRL3'],
  ['LS-ACC', 'Land Search Operator', 'LS'],
  ['USAR1-ACC', 'Urban Search and Rescue Cat 1 Operator', 'USAR1'],
  ['RCR-ACC', 'Road Crash Rescue Operator', 'RCR'],
  ['GLR2-ACC', 'General Land Rescue Operator', 'GLR'],
  ['LAR-ACC', 'Large Animal Rescue Operator', 'LAR'],
  ['VR-ACC2', 'Vertical Rescue Operator', 'VR'],
  ['CFR-ACC', 'Community First Responder', 'CFR'],
  ['ASAR-ACC', 'Alpine Search and Rescue Operator', 'ASAR'],
  ['DRL1-ACC', 'Driver Authorisation Level 1', 'DRL1'],
  ['DRL2-ACC', 'Driver Authorisation Level 2', 'DRL2'],
  ['DRL3-ACC', 'Driver Authorisation Level 3', 'DRL3'],
  ['HCV1-ACC', 'High Clearance Vehicles - Logistics driver', 'HCV1'],
  ['HCV2-ACC', 'High Clearance Vehicles - Operational Driver (General)', 'HCV2'],
  ['HCV3-ACC', 'High Clearance Vehicles - Operational Driver (Flood)', 'HCV3'],
];

const normalise = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const CODES = new Map(TAGS.map(([code, , abbr]) => [normalise(code), abbr]));
const FULL = new Map(TAGS.map(([, full, abbr]) => [normalise(full), abbr]));

// In display order. Each group shows only the highest the member has.
const LADDERS: string[][] = [
  ['FTL', 'FO', 'FOF', 'JR'],
  ['FRL3', 'FRL1'],
  ['BOAT'],
  ['FRL2'],
  ['GLR'],
  ['USAR1'],
  ['RCR'],
  ['VR'],
  ['LS'],
  ['LAR'],
  ['CFR'],
  ['ASAR'],
  ['DRL3', 'DRL2', 'DRL1'],
  ['HCV3', 'HCV2', 'HCV1'],
  ['CL2', 'CL1'],
  ['SWDH', 'SWDG'],
];

// Left out when the member has GLR, which includes them.
const IN_GLR = ['USAR1', 'RCR'];

// Field qualifications, left out when the member has any of SKILLS.
const FIELD = ['FTL', 'FO', 'FOF', 'JR'];
// prettier-ignore
const SKILLS = ['SWDG', 'SWDH', 'CL1', 'CL2', 'FRL1', 'FRL2', 'FRL3', 'BOAT', 'VR', 'GLR', 'RCR', 'LS', 'USAR1',
  'LAR', 'CFR', 'ASAR', 'HCV1', 'HCV2', 'HCV3'];

// How each badge is coloured; the rest are left plain.
const TONES: Record<string, BadgeTone> = {
  FRL1: 'flood',
  FRL2: 'flood',
  FRL3: 'flood',
  BOAT: 'flood',
  HCV2: 'flood',
  HCV3: 'flood',
  SWDG: 'storm',
  SWDH: 'storm',
  CL1: 'storm',
  CL2: 'storm',
  GLR: 'rescue',
  USAR1: 'rescue',
  RCR: 'rescue',
  VR: 'rescue',
  LS: 'search',
  LAR: 'rescue',
  CFR: 'rescue',
  ASAR: 'rescue',
};

export type ShortQualification = { abbr: string; name: string; tone?: BadgeTone };

function abbreviate(t: CapabilityTag): string | undefined {
  const name = t.name ? normalise(t.name) : '';
  const description = t.description ? normalise(t.description) : '';
  return CODES.get(name) ?? FULL.get(description) ?? FULL.get(name);
}

// The member's main qualifications, abbreviated, in display order, each with its full
// name for screen readers. Tags not listed above are left out.
export function shortQualifications(tags: CapabilityTag[]): ShortQualification[] {
  const has = new Map<string, string>();
  for (const t of tags) {
    const abbr = abbreviate(t);
    if (abbr) has.set(abbr, t.description || t.name || abbr);
  }
  const hidden = [...(has.has('GLR') ? IN_GLR : []), ...(SKILLS.some((a) => has.has(a)) ? FIELD : [])];
  const shown: ShortQualification[] = [];
  for (const ladder of LADDERS) {
    const abbr = ladder.find((a) => has.has(a));
    if (abbr && !hidden.includes(abbr)) shown.push({ abbr, name: has.get(abbr)!, tone: TONES[abbr] });
  }
  return shown;
}
