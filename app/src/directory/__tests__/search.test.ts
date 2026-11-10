import { matchesUnit } from '../search';

const kuringgai = { name: 'Ku-ring-gai Unit', code: 'KUR' };
const hornsby = { name: 'Hornsby Unit', code: 'HOR' };

describe('matchesUnit', () => {
  it('matches everything when the search is empty', () => {
    expect(matchesUnit(hornsby, '')).toBe(true);
    expect(matchesUnit(hornsby, '  ')).toBe(true);
  });

  it('matches part of the name, ignoring case and punctuation', () => {
    expect(matchesUnit(hornsby, 'horn')).toBe(true);
    expect(matchesUnit(kuringgai, 'ku-ring')).toBe(true);
    expect(matchesUnit(kuringgai, 'kuring')).toBe(true);
    expect(matchesUnit(kuringgai, 'RING GAI')).toBe(true);
    expect(matchesUnit(hornsby, 'parra')).toBe(false);
  });

  it('matches the whole code', () => {
    expect(matchesUnit(kuringgai, 'kur')).toBe(true);
    expect(matchesUnit({ name: 'Parramatta Unit', code: 'PAR' }, 'par')).toBe(true);
    expect(matchesUnit(hornsby, 'kur')).toBe(false);
  });

  it('needs every word to match', () => {
    expect(matchesUnit(hornsby, 'hornsby unit')).toBe(true);
    expect(matchesUnit(hornsby, 'hornsby city')).toBe(false);
  });

  it('matches units without a code by name', () => {
    expect(matchesUnit({ name: 'State Headquarters' }, 'state')).toBe(true);
    expect(matchesUnit({ name: 'State Headquarters' }, 'hor')).toBe(false);
  });
});
