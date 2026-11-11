import { looksLikeEmail, otherRole, requestsSummary, roleLabel, sortMembers } from '../logic';

describe('roles', () => {
  it('labels and flips', () => {
    expect(roleLabel('ADMIN')).toBe('Admin');
    expect(roleLabel('MEMBER')).toBe('Member');
    expect(otherRole('ADMIN')).toBe('MEMBER');
    expect(otherRole('MEMBER')).toBe('ADMIN');
  });
});

describe('sortMembers', () => {
  it('puts admins first, then sorts by name', () => {
    const sorted = sortMembers([
      { personId: '1', name: 'Zoe', role: 'ADMIN' },
      { personId: '2', name: 'Amy', role: 'MEMBER' },
      { personId: '3', name: 'Bob', role: 'MEMBER' },
      { personId: '4', name: 'Abe', role: 'ADMIN' },
    ]);
    expect(sorted.map((m) => m.name)).toEqual(['Abe', 'Zoe', 'Amy', 'Bob']);
  });
});

describe('requestsSummary', () => {
  it('counts people', () => {
    expect(requestsSummary(1)).toBe('1 person is waiting');
    expect(requestsSummary(3)).toBe('3 people are waiting');
  });
});

describe('looksLikeEmail', () => {
  it('accepts an address and rejects the rest', () => {
    expect(looksLikeEmail(' sam@ses.nsw.gov.au ')).toBe(true);
    expect(looksLikeEmail('sam@')).toBe(false);
    expect(looksLikeEmail('sam smith@x.com')).toBe(false);
  });
});
