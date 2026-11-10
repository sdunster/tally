import { render, screen } from '@testing-library/react-native';

import { Avatar, initials } from '../Avatar';

describe('initials', () => {
  it.each([
    ['Jane Citizen', 'JC'],
    ['Mary Anne van der Berg', 'MB'],
    ['  prince  ', 'P'],
    ['', ''],
  ])('"%s" is "%s"', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

describe('<Avatar />', () => {
  it('shows the initials', async () => {
    await render(<Avatar name="Jane Citizen" />);
    expect(screen.getByText('JC')).toBeOnTheScreen();
  });
});
