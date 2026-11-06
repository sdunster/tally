import { buildSearchText } from '../db';
import { contactLocationIds, contactTitle, type Contact, type UnitAssignment } from '../types';

const home: UnitAssignment = {
  entityId: 'e1',
  name: 'Hornsby Unit',
  code: 'HOR',
  locationId: 'hornsby',
  isPrimary: true,
};

function contact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 'm1',
    firstName: 'Ann',
    lastName: 'Smith',
    preferredName: null,
    memberNumber: '40064936',
    locationId: 'hornsby',
    unit: 'Hornsby Unit',
    mobile: '+61400000001',
    email: null,
    phones: [],
    capabilityTags: [],
    units: [home],
    ...overrides,
  };
}

describe('contactTitle', () => {
  it('prefers a rank, then a role, then a position, primary unit first', () => {
    expect(contactTitle({ units: [{ ...home, roles: ['Storm Team Leader'] }] })).toBe('Storm Team Leader');
    expect(
      contactTitle({
        units: [
          { ...home, roles: ['Storm Team Leader'] },
          { entityId: 'e2', ranks: ['Unit Commander'], isPrimary: false },
        ],
      }),
    ).toBe('Unit Commander');
    expect(contactTitle({ units: [{ ...home, positions: ['Zone Officer'] }] })).toBe('Zone Officer');
    expect(contactTitle({ units: [home] })).toBeNull();
  });
});

describe('contactLocationIds', () => {
  it('lists the primary unit and other SESLogin units once each', () => {
    const units: UnitAssignment[] = [
      home,
      { entityId: 'e2', locationId: 'ku-ring-gai', isPrimary: false },
      { entityId: 'e3', name: 'Community Action Team', isPrimary: false },
    ];
    expect(contactLocationIds({ locationId: 'hornsby', units })).toEqual(['hornsby', 'ku-ring-gai']);
  });
});

describe('buildSearchText', () => {
  it('includes ranks, roles, capabilities and every phone number', () => {
    const text = buildSearchText(
      contact({
        units: [{ ...home, ranks: ['Unit Commander'] }],
        capabilityTags: [{ id: 12, name: 'Chainsaw' }],
        phones: [
          { number: '+61400000001', types: ['SMS'] },
          { number: '(02) 5550 1234', types: ['Home Phone'] },
        ],
      }),
    );
    for (const word of ['commander', 'chainsaw', 'hor', '61400000001', '0400000001', '0255501234', '61255501234']) {
      expect(text.split(' ')).toContain(word);
    }
  });
});
