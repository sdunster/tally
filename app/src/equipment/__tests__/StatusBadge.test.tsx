import { render, screen } from '@testing-library/react-native';

import { light } from '@/theme/colors';

import { statusColor, StatusBadge } from '../StatusBadge';
import { statusLabel } from '../types';

describe('statusColor', () => {
  it('maps statuses to palette colours', () => {
    expect(statusColor('IN_SERVICE', light)).toBe(light.success);
    expect(statusColor('HAS_ISSUE', light)).toBe(light.caution);
    expect(statusColor('OUT_OF_SERVICE', light)).toBe(light.danger);
  });
});

describe('<StatusBadge />', () => {
  it('names the status in its colour', async () => {
    await render(<StatusBadge status="OUT_OF_SERVICE" c={light} />);
    expect(screen.getByText(statusLabel('OUT_OF_SERVICE'))).toHaveStyle({ color: light.danger });
  });
});
