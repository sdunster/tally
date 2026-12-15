import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import MeetingEdit from '@/app/(tabs)/(more,signin,contacts,tasks,calendar,map,locate,equipment,reservations,notes,photos,oncall,agendas,units)/meeting-edit';

import type { Meeting } from '../types';

// The header's Save is rendered by the navigator, so here it is put on the screen.
jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'm' }),
  Stack: { Screen: ({ options }: { options: { headerRight: () => ReactElement } }) => options.headerRight() },
}));
jest.mock('@/components/KeyboardAwareScrollView', () => ({
  KeyboardAwareScrollView: jest.requireActual('react-native').View,
}));
// A picker that, pressed, picks an hour earlier than it shows.
jest.mock('@/signin/components/DateTimeField', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    DateTimeField: ({ value, onChange, label }: { value: Date; onChange: (d: Date) => void; label: string }) => (
      <Text accessibilityLabel={label} onPress={() => onChange(new Date(value.getTime() - 3600_000))} />
    ),
  };
});
const mockApi = { get: jest.fn(), update: jest.fn() };
const mockContext = { api: mockApi, location: null, changed: jest.fn() };
jest.mock('../AgendasContext', () => ({ useAgendas: () => mockContext }));

const meeting: Meeting = {
  id: 'm',
  locationId: 'l',
  title: 'Unit meeting',
  description: 'Training room',
  startsAt: 1_700_000_000,
  startedAt: null,
  finishedAt: null,
  status: 'PLANNED',
  items: [],
  version: 4,
  createdBy: null,
  updatedBy: null,
};
const started = 1_700_000_340;
const finished = started + 7200;

async function open(fields: Partial<Meeting>) {
  mockApi.get.mockResolvedValue({ ...meeting, ...fields });
  mockApi.update.mockReset().mockResolvedValue(meeting);
  await render(<MeetingEdit />);
  await screen.findByLabelText('Title');
}
const press = (what: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => {
    fireEvent.press(what);
  });

describe('<MeetingEdit />', () => {
  it('has only the planned start until the meeting has started', async () => {
    await open({});
    expect(screen.getByLabelText('Starts')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Started')).toBeNull();
    expect(screen.queryByLabelText('Finished')).toBeNull();
  });

  it('saves a corrected time, leaving out the one that wasn’t touched', async () => {
    await open({ status: 'FINISHED', startedAt: started, finishedAt: finished });
    expect(screen.getByLabelText('Planned start')).toBeOnTheScreen();
    await press(screen.getByLabelText('Finished'));
    await press(screen.getByText('Save'));
    const input = mockApi.update.mock.calls[0][2];
    expect(mockApi.update).toHaveBeenCalledWith('m', 4, expect.objectContaining({ title: 'Unit meeting' }));
    expect(input.startedAt).toBeUndefined();
    expect(input.finishedAt).toBe(Math.floor((finished - 3600) / 60) * 60);
  });

  it('says why a meeting can’t finish before it started, and won’t save it', async () => {
    await open({ status: 'FINISHED', startedAt: started, finishedAt: started + 60 });
    await press(screen.getByLabelText('Finished'));
    expect(screen.getByText(/can’t finish before it started/)).toBeOnTheScreen();
    await press(screen.getByText('Save'));
    expect(mockApi.update).not.toHaveBeenCalled();
  });
});
