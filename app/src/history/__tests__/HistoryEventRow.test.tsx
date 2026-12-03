import { fireEvent, render, screen } from '@testing-library/react-native';

import { light } from '@/theme/colors';

import { HistoryEventRow } from '../components/HistoryEventRow';
import type { ChangeEvent } from '../types';

const event = (over: Partial<ChangeEvent> = {}): ChangeEvent => ({
  id: 'e1',
  at: 1_764_000_000,
  entityType: 'task',
  action: 'updated',
  label: 'Restock first aid box',
  changes: [{ field: 'title', before: '"Restock"', after: '"Restock first aid box"' }],
  comment: null,
  actorName: 'Sam Lee',
  isSystem: false,
  via: 'tally-web',
  people: [],
  references: [],
  ...over,
});

describe('<HistoryEventRow />', () => {
  it('shows who changed what, how, and the before and after', async () => {
    await render(<HistoryEventRow event={event({ comment: 'Clearer' })} last c={light} />);
    expect(screen.getByText('Sam Lee')).toBeTruthy();
    expect(screen.getByText(/changed the title/)).toBeTruthy();
    expect(screen.getByText(/on the web/)).toBeTruthy();
    expect(screen.getByText('Clearer')).toBeTruthy();
    expect(screen.getByText('Restock')).toBeTruthy();
    expect(screen.getByText(/Restock first aid box/)).toBeTruthy();
  });

  it('folds away what a record was created with until asked', async () => {
    await render(<HistoryEventRow event={event({ action: 'created', isSystem: true })} last c={light} />);
    expect(screen.getByText(/Tally/)).toBeTruthy();
    expect(screen.queryByText('Title')).toBeNull();
    await fireEvent.press(screen.getByText('Show details'));
    expect(screen.getByText('Title')).toBeTruthy();
  });
});
