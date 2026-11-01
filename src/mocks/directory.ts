import type { DirectoryUnit } from '@/directory/types';

// A stand-in for the units in SESLogin's sync feed, used with EXPO_PUBLIC_MOCK_AUTH=1 and
// served by the mock sync server (src/mocks/contacts.ts). The details are invented:
// positions are near each town's centre, phone numbers are in ACMA's range for fiction
// ((02) 5550 xxxx) and email addresses are at example.com. Kiama and Ku-ring-gai match
// the units in the other mocks. As in the real data, a zone and State Headquarters are
// listed with fewer details, and one unit has no position.

type Seed = [id: string, name: string, code: string, suburb: string, postcode: string, lat?: number, lng?: number];

const seeds: Seed[] = [
  ['bankstown', 'Bankstown Unit', 'BAN', 'Bankstown', '2200', -33.9173, 151.0335],
  ['dubbo', 'Dubbo Unit', 'DUB', 'Dubbo', '2830', -32.2569, 148.6011],
  ['kiama', 'Kiama Unit', 'KMA', 'Kiama', '2533', -34.6713, 150.8542],
  ['ku-ring-gai', 'Ku-ring-gai Unit', 'KUR', 'Gordon', '2072', -33.7563, 151.1522],
  ['lismore', 'Lismore City Unit', 'LIS', 'Lismore', '2480', -28.8135, 153.2773],
  ['newcastle', 'Newcastle Unit', 'NEW', 'Newcastle', '2300', -32.9283, 151.7817],
  ['parramatta', 'Parramatta Unit', 'PAR', 'Parramatta', '2150', -33.8148, 151.0017],
  ['penrith', 'Penrith Unit', 'PEN', 'Penrith', '2750'],
  ['wagga-wagga', 'Wagga Wagga Unit', 'WAG', 'Wagga Wagga', '2650', -35.1082, 147.3598],
  ['wollongong', 'Wollongong Unit', 'WOL', 'Wollongong', '2500', -34.4278, 150.8931],
];

const ACCREDITATIONS = [
  'Flood Rescue in Water',
  'Flood Rescue on Water',
  'GLR',
  'CFR',
  'Road Crash Rescue',
  'Vertical Rescue',
  'Large Animal Rescue',
];
const STATUSES = ['Available', 'Not Applicable', 'Available', 'Provisional', 'Available'];

const units: DirectoryUnit[] = seeds.map(([id, name, code, suburb, postcode, latitude, longitude], i) => {
  const line1 = `${10 + i * 7} Example Street`;
  return {
    id,
    name,
    code,
    address: { line1, suburb, state: 'NSW', postcode, formatted: `${line1}, ${suburb} NSW ${postcode}` },
    postalAddress:
      i % 3 === 0
        ? {
            line1: `PO Box ${100 + i}`,
            suburb,
            state: 'NSW',
            postcode,
            formatted: `PO Box ${100 + i}, ${suburb} NSW ${postcode}`,
          }
        : undefined,
    latitude,
    longitude,
    phone: `(02) 5550 ${String(1000 + i * 111).padStart(4, '0')}`,
    email: `${id}@example.com`,
    accreditations: ACCREDITATIONS.map((type, j) => {
      const status = STATUSES[(i + j) % STATUSES.length];
      return status === 'Available' ? { type, status, number: `${code}-${j + 1}` } : { type, status };
    }),
  };
});

units.push(
  {
    id: 'metro-zone',
    name: 'Metro Zone',
    address: {
      line1: '1 Example Avenue',
      suburb: 'Sydney Olympic Park',
      state: 'NSW',
      postcode: '2127',
      formatted: '1 Example Avenue, Sydney Olympic Park NSW 2127',
    },
    latitude: -33.8473,
    longitude: 151.0697,
    email: 'metro.zone@example.com',
  },
  { id: 'state-headquarters', name: 'State Headquarters' },
);

export const mockDirectoryUnits: DirectoryUnit[] = units.sort((a, b) => a.name.localeCompare(b.name));
