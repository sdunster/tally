import type { DirectoryApi, DirectoryUnit } from '@/directory/types';

// A stand-in for SESLogin's unit directory, used with EXPO_PUBLIC_MOCK_AUTH=1. Like the
// server's placeholders, the details are invented: positions are near each town's
// centre, phone numbers are in ACMA's ranges for fiction ((02) 5550 xxxx and
// (02) 7010 xxxx) and email addresses are at example.com. Hornsby and Ku-ring-gai
// match the units in the other mocks.

type Seed = [
  id: string,
  name: string,
  code: string,
  place: string,
  postcode: number,
  lat: number,
  lng: number,
  hq: string,
];

const seeds: Seed[] = [
  ['bankstown', 'Bankstown Unit', 'BAN', 'Bankstown', 2200, -33.9173, 151.0335, 'Metro Zone Headquarters'],
  ['dubbo', 'Dubbo Unit', 'DUB', 'Dubbo', 2830, -32.2569, 148.6011, 'Western Zone Headquarters'],
  ['hornsby', 'Hornsby Unit', 'HOR', 'Hornsby', 2077, -33.7048, 151.0993, 'Metro Zone Headquarters'],
  ['ku-ring-gai', 'Ku-ring-gai Unit', 'KUR', 'Gordon', 2072, -33.7563, 151.1522, 'Metro Zone Headquarters'],
  ['lismore', 'Lismore City Unit', 'LIS', 'Lismore', 2480, -28.8135, 153.2773, 'Northern Zone Headquarters'],
  ['newcastle', 'Newcastle Unit', 'NEW', 'Newcastle', 2300, -32.9283, 151.7817, 'Northern Zone Headquarters'],
  ['parramatta', 'Parramatta Unit', 'PAR', 'Parramatta', 2150, -33.8148, 151.0017, 'Metro Zone Headquarters'],
  ['penrith', 'Penrith Unit', 'PEN', 'Penrith', 2750, -33.7507, 150.6877, 'Metro Zone Headquarters'],
  ['wagga-wagga', 'Wagga Wagga Unit', 'WAG', 'Wagga Wagga', 2650, -35.1082, 147.3598, 'Southern Zone Headquarters'],
  ['wollongong', 'Wollongong Unit', 'WOL', 'Wollongong', 2500, -34.4278, 150.8931, 'Southern Zone Headquarters'],
];

const units: DirectoryUnit[] = seeds.map(([id, name, code, place, postcode, latitude, longitude, hq], i) => {
  const slug = id.replace(/[^a-z0-9]+/g, '-');
  return {
    id,
    name,
    code,
    address: `${10 + i * 7} Example Street, ${place} NSW ${postcode}`,
    latitude,
    longitude,
    parentHeadquarters: hq,
    phoneNumbers: [
      { label: 'Unit HQ', number: `(02) 5550 ${String(1000 + i * 111).padStart(4, '0')}` },
      { label: 'Unit Commander', number: `(02) 7010 ${String(2000 + i * 37).padStart(4, '0')}` },
      { label: 'Flood and storm help', number: '132 500' },
    ],
    emailAddresses: [
      { label: 'Unit', address: `${slug}@example.com` },
      { label: 'Unit Commander', address: `${slug}.commander@example.com` },
    ],
    placeholder: true,
  };
});

const delay = () => new Promise((resolve) => setTimeout(resolve, 200));

export const mockDirectoryApi: DirectoryApi = {
  async units() {
    await delay();
    return units;
  },
};
