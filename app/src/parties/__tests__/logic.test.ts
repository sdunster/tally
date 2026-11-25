import {
  addParty,
  contactParty,
  isMember,
  memberParty,
  partyInput,
  partyKey,
  removeParty,
  sameParties,
  searchParties,
  textParty,
} from '../logic';

const sam = memberParty('m1', 'Sam Lee');
const soc = contactParty('c1', 'SOC');
const council = textParty('  Council   office ')!;

describe('parties', () => {
  it('trims and collapses free text, and drops a blank one', () => {
    expect(council).toEqual({ kind: 'TEXT', id: null, name: 'Council office' });
    expect(textParty('   ')).toBeNull();
  });

  it('turns each kind into its API input', () => {
    expect(partyInput(sam)).toEqual({ personId: 'm1' });
    expect(partyInput(soc)).toEqual({ contactId: 'c1' });
    expect(partyInput(council)).toEqual({ text: 'Council office' });
  });

  it('keys members and contacts by ID, so the same ID of two kinds differs', () => {
    expect(partyKey(sam)).not.toBe(partyKey(contactParty('m1', 'Sam Lee')));
    expect(partyKey(council)).toBe('TEXT:Council office');
  });

  it('adds without repeats and removes by key', () => {
    const list = addParty(addParty([sam], soc), memberParty('m1', 'Sam (renamed)'));
    expect(list).toEqual([sam, soc]);
    expect(removeParty(list, sam)).toEqual([soc]);
  });

  it('compares lists in any order', () => {
    expect(sameParties([sam, soc], [soc, sam])).toBe(true);
    expect(sameParties([sam], [sam, soc])).toBe(false);
  });

  it('knows a member by person ID', () => {
    expect(isMember(sam, 'm1')).toBe(true);
    expect(isMember(soc, 'c1')).toBe(false);
    expect(isMember(sam, null)).toBe(false);
  });
});

describe('searchParties', () => {
  const zoe = memberParty('1', 'Zoë Adams');
  const sam2 = memberParty('2', 'Sam Smith');
  const samira = contactParty('3', 'Samira Khan');
  const all = [zoe, sam2, samira];
  const ids = (ps: { id: string | null }[]) => ps.map((p) => p.id);

  it('keeps everyone for a blank query', () => {
    expect(ids(searchParties(all, '  '))).toEqual(['1', '2', '3']);
  });

  it('needs every word, ignoring case and accents', () => {
    expect(ids(searchParties(all, 'sam'))).toEqual(['2', '3']);
    expect(ids(searchParties(all, 'SAM smi'))).toEqual(['2']);
    expect(ids(searchParties(all, 'zoe'))).toEqual(['1']);
  });

  it('leaves out excluded parties by key', () => {
    expect(ids(searchParties(all, 'sam', [partyKey(samira)]))).toEqual(['2']);
  });
});
