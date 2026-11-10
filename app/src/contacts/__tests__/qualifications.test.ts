import { shortQualifications } from '../qualifications';

// Tags as SES sends them: the code is the name.
const abbrs = (...codes: string[]) => shortQualifications(codes.map((name, id) => ({ id, name }))).map((q) => q.abbr);

describe('shortQualifications', () => {
  it('shows only the highest field qualification', () => {
    expect(abbrs('JR', 'FO', 'FIELD-ACC', 'FTL-ACC')).toEqual(['FTL']);
    expect(abbrs('JR', 'FO', 'FIELD-ACC')).toEqual(['FO']);
    expect(abbrs('JR', 'FO')).toEqual(['FOF']);
    expect(abbrs('JR')).toEqual(['JR']);
  });

  it('shows only the highest of each ladder', () => {
    expect(
      abbrs(
        'SWDG-ACC',
        'SWDH-ACC',
        'CL1-ACC',
        'CL2-ACC',
        'FRL1-ACC',
        'FRL3-ACC',
        'DRL1-ACC',
        'DRL2-ACC',
        'HCV1-ACC',
        'HCV3-ACC',
      ),
    ).toEqual(['FRL3', 'DRL2', 'HCV3', 'CL2', 'SWDH']);
    expect(abbrs('SWDG-ACC', 'FRL1-ACC')).toEqual(['FRL1', 'SWDG']);
  });

  it('shows boat and FRL2 together', () => {
    expect(abbrs('FRL2-ACC', 'BOAT-ACC')).toEqual(['BOAT', 'FRL2']);
  });

  it('leaves out USAR1 and RCR when the member has GLR', () => {
    expect(abbrs('RCR-ACC', 'USAR1-ACC', 'GLR2-ACC', 'VR-ACC2')).toEqual(['GLR', 'VR']);
    expect(abbrs('RCR-ACC', 'USAR1-ACC')).toEqual(['USAR1', 'RCR']);
  });

  it('shows the rest in display order', () => {
    expect(abbrs('ASAR-ACC', 'CFR-ACC', 'LAR-ACC', 'LS-ACC', 'VR-ACC2')).toEqual(['VR', 'LS', 'LAR', 'CFR', 'ASAR']);
  });

  it('leaves out field qualifications when the member has a skill', () => {
    for (const skill of ['SWDG-ACC', 'SWDH-ACC', 'CL1-ACC', 'FRL2-ACC', 'GLR2-ACC', 'RCR-ACC', 'HCV1-ACC']) {
      expect(abbrs('FTL-ACC', 'FIELD-ACC', 'FO', 'JR', skill)).not.toContainEqual(
        expect.stringMatching(/^(FTL|FO|FOF|JR)$/),
      );
    }
    expect(abbrs('FTL-ACC', 'CL2-ACC', 'DRL2-ACC')).toEqual(['DRL2', 'CL2']);
  });

  it('keeps field qualifications alongside driver authorisations', () => {
    expect(abbrs('FIELD-ACC', 'DRL1-ACC')).toEqual(['FO', 'DRL1']);
  });

  it('names each by its description', () => {
    expect(shortQualifications([{ id: 1, name: 'FTL-ACC', description: 'Field Team leader' }])).toEqual([
      { abbr: 'FTL', name: 'Field Team leader' },
    ]);
  });

  it('falls back to the full name', () => {
    expect(
      shortQualifications([
        { id: 1, name: 'Something else', description: 'field  team LEADER ' },
        { id: 2, name: 'Driver Authorisation Level 3' },
      ]).map((q) => q.abbr),
    ).toEqual(['FTL', 'DRL3']);
  });

  it('colours flood, storm, rescue and search badges', () => {
    const tones = (...codes: string[]) =>
      shortQualifications(codes.map((name, id) => ({ id, name }))).map((q) => [q.abbr, q.tone]);
    expect(tones('FRL3-ACC', 'BOAT-ACC', 'GLR2-ACC', 'LS-ACC', 'CFR-ACC', 'HCV2-ACC', 'CL1-ACC')).toEqual([
      ['FRL3', 'flood'],
      ['BOAT', 'flood'],
      ['GLR', 'rescue'],
      ['LS', 'search'],
      ['CFR', 'rescue'],
      ['HCV2', 'flood'],
      ['CL1', 'storm'],
    ]);
    expect(tones('FIELD-ACC', 'DRL1-ACC', 'HCV1-ACC')).toEqual([
      ['DRL1', undefined],
      ['HCV1', undefined],
    ]);
  });

  it('ignores case, unknown tags and tags without names', () => {
    expect(abbrs('ftl-acc ', 'BEAF-ACC', 'Chainsaw')).toEqual(['FTL']);
    expect(shortQualifications([{ id: 3 }])).toEqual([]);
  });
});
