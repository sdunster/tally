import { shortAccreditations } from '../accreditations';

const available = (...types: string[]) => types.map((type) => ({ type, status: 'Available' }));
const abbrs = (...types: string[]) => shortAccreditations(available(...types)).map((a) => a.abbr);

describe('shortAccreditations', () => {
  it('abbreviates in display order', () => {
    expect(
      abbrs(
        'Vertical Rescue',
        'Large Animal Rescue',
        'CFR',
        'Flood Rescue on Water',
        'Road Crash Rescue',
        'Flood Rescue in Water',
      ),
    ).toEqual(['FRIW', 'FROW', 'CFR', 'RCR', 'VR', 'LAR']);
  });

  it('leaves out RCR when the unit has GLR', () => {
    expect(abbrs('Road Crash Rescue', 'GLR', 'Vertical Rescue')).toEqual(['GLR', 'VR']);
  });

  it('shows only available accreditations', () => {
    expect(
      shortAccreditations([
        { type: 'GLR', status: 'Not Applicable' },
        { type: 'Road Crash Rescue', status: 'available' },
        { type: 'Vertical Rescue', status: 'Provisional' },
        { type: 'Large Animal Rescue' },
      ]).map((a) => a.abbr),
    ).toEqual(['RCR']);
  });

  it('ignores case and unknown types', () => {
    expect(abbrs('flood rescue IN water', 'Swiftwater Rescue')).toEqual(['FRIW']);
  });

  it('keeps the directory’s name for each', () => {
    expect(shortAccreditations(available('General Land Rescue'))).toEqual([
      { abbr: 'GLR', type: 'General Land Rescue', tone: 'rescue' },
    ]);
  });

  it('colours flood and rescue accreditations', () => {
    expect(
      shortAccreditations(available('Flood Rescue on Water', 'CFR', 'Vertical Rescue')).map((a) => [a.abbr, a.tone]),
    ).toEqual([
      ['FROW', 'flood'],
      ['CFR', 'rescue'],
      ['VR', 'rescue'],
    ]);
  });

  it('is empty without accreditations', () => {
    expect(shortAccreditations(undefined)).toEqual([]);
  });
});
