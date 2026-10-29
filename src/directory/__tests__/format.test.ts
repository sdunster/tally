import { formatAddress } from '../format';

describe('formatAddress', () => {
  it('prefers the formatted address', () => {
    expect(formatAddress({ line1: '1 Main St', formatted: '1 Main St, Hornsby NSW 2077' })).toBe(
      '1 Main St, Hornsby NSW 2077',
    );
  });

  it('builds one from the parts it has', () => {
    expect(formatAddress({ line1: '1 Main St', suburb: 'Hornsby', state: 'NSW', postcode: '2077' })).toBe(
      '1 Main St, Hornsby NSW 2077',
    );
    expect(formatAddress({ suburb: 'Hornsby' })).toBe('Hornsby');
  });

  it('is null when there is nothing', () => {
    expect(formatAddress(undefined)).toBeNull();
    expect(formatAddress({})).toBeNull();
    expect(formatAddress({ formatted: ' ' })).toBeNull();
  });
});
