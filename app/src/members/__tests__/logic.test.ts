import {
  looksLikeEmail,
  memberPerson,
  otherRole,
  requestsSummary,
  roleLabel,
  searchMembers,
  sortMembers,
} from '../logic';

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

describe('memberPerson', () => {
  it('splits the name at the first word', () => {
    expect(memberPerson({ personId: '1', name: 'Mary Anne Smith' })).toEqual({
      id: '1',
      firstName: 'Mary',
      lastName: 'Anne Smith',
    });
    expect(memberPerson({ personId: '2', name: '  Cher ' })).toEqual({ id: '2', firstName: 'Cher', lastName: '' });
  });
});

describe('searchMembers', () => {
  const members = [
    { personId: '1', name: 'Zoë Adams', role: 'MEMBER' as const },
    { personId: '2', name: 'Sam Smith', role: 'ADMIN' as const },
    { personId: '3', name: 'Samira Khan', role: 'MEMBER' as const },
  ];
  const ids = (ms: { personId: string }[]) => ms.map((m) => m.personId);

  it('keeps everyone for a blank query', () => {
    expect(ids(searchMembers(members, '  '))).toEqual(['1', '2', '3']);
  });

  it('needs every word, ignoring case and accents', () => {
    expect(ids(searchMembers(members, 'sam'))).toEqual(['2', '3']);
    expect(ids(searchMembers(members, 'SAM smi'))).toEqual(['2']);
    expect(ids(searchMembers(members, 'zoe'))).toEqual(['1']);
  });

  it('leaves out excluded people', () => {
    expect(ids(searchMembers(members, 'sam', ['3']))).toEqual(['2']);
  });
});
