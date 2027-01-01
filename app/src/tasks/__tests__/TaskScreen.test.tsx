import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import EditTask from '@/app/(tabs)/(more,signin,contacts,tasks,calendar,map,locate,equipment,reservations,notes,photos,oncall,agendas,units)/task';

import type { Task } from '../types';

// The header's buttons are rendered by the navigator, so here they are put on the screen.
jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: 't' }),
  Stack: {
    Screen: ({ options }: { options: { headerLeft: () => ReactElement; headerRight: () => ReactElement | null } }) => (
      <>
        {options.headerLeft()}
        {options.headerRight()}
      </>
    ),
  },
}));
jest.mock('@/components/KeyboardAwareScrollView', () => ({
  KeyboardAwareScrollView: jest.requireActual('react-native').View,
}));
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', name: 'Alex Morgan' } }) }));
// The attachment sections talk to their own APIs; only whether they're there matters here.
jest.mock('@/attachments', () => {
  const { Text } = jest.requireActual('react-native');
  const photos = { items: [], remaining: 10, blocking: false, changed: false, assetIds: [], reset: () => {} };
  return {
    PhotoAttachments: () => <Text>Add photos</Text>,
    PhotoGallery: () => <Text>Photo gallery</Text>,
    useAttachedPhotos: () => photos,
  };
});
jest.mock('@/linkednotes', () => {
  const { Text } = jest.requireActual('react-native');
  const linked = { noteIds: [], changed: false, reset: () => {} };
  return {
    LinkedNotes: () => <Text>Link note</Text>,
    LinkedNotesList: () => <Text>Linked notes</Text>,
    useLinkedNotes: () => linked,
  };
});
jest.mock('@/linkeddocuments', () => {
  const { Text } = jest.requireActual('react-native');
  const linked = { documentIds: [], changed: false, reset: () => {} };
  return {
    LinkedDocuments: () => <Text>Link document</Text>,
    LinkedDocumentsList: () => <Text>Linked documents</Text>,
    useLinkedDocuments: () => linked,
  };
});
jest.mock('@/history', () => ({ HistoryLink: () => null }));
jest.mock('@/parties/PartyPicker', () => ({ PartyPicker: () => null }));

const mockApi = { task: jest.fn(), updateTask: jest.fn(), deleteTask: jest.fn(), taskLists: jest.fn() };
const mockContext = {
  api: mockApi,
  location: { id: 'kiama', name: 'Kiama Unit' },
  lists: [{ id: 'vehicles', name: 'Vehicles', locationId: 'kiama' }],
  list: null,
  changed: jest.fn(),
};
jest.mock('@/tasks/TasksContext', () => ({ useTasksContext: () => mockContext }));

const task: Task = {
  id: 't',
  title: 'Replace the flood boat bung',
  description: 'The old one was cracked.',
  locationId: 'kiama',
  list: { id: 'vehicles', name: 'Vehicles' },
  dueDate: null,
  showDate: '2026-12-01',
  overdue: false,
  overdueFrom: null,
  recurrence: null,
  assigneeIds: [],
  assignees: [{ kind: 'MEMBER', id: 'p1', name: 'Sam Lee' }],
  assignedToViewer: false,
  photos: [],
  photoAssetIds: [],
  notes: [],
  noteIds: [],
  documents: [],
  documentIds: [],
  open: true,
  version: 3,
  createdBy: null,
  completedAt: null,
  completedBy: null,
  lastCompletedAt: null,
  lastCompletedBy: null,
};

async function open(fields: Partial<Task>) {
  mockApi.task.mockResolvedValue({ ...task, ...fields });
  await render(<EditTask />);
  await screen.findByText(fields.open === false ? 'Close' : 'Cancel');
}

describe('task screen', () => {
  it('edits an open task', async () => {
    await open({});
    expect(screen.getByLabelText('Title')).toBeOnTheScreen();
    expect(screen.getByText('Save')).toBeOnTheScreen();
    expect(screen.getByText('Add photos')).toBeOnTheScreen();
  });

  it('shows a completed task without anything to change', async () => {
    // Noon UTC on 10 Dec 2026, so 10 Dec in Sydney too.
    await open({ open: false, completedAt: 1_796_904_000, completedBy: 'Sam Lee' });
    expect(screen.getByText(/^Completed .*10 Dec( 2026)? by Sam Lee\. It can’t be changed\.$/)).toBeOnTheScreen();
    expect(screen.getByText('Replace the flood boat bung')).toBeOnTheScreen();
    expect(screen.getByText('The old one was cracked.')).toBeOnTheScreen();
    expect(screen.getByText('Vehicles')).toBeOnTheScreen();
    expect(screen.getByText('Sam Lee')).toBeOnTheScreen();
    expect(screen.getByText('Linked notes')).toBeOnTheScreen();
    expect(screen.queryByText('Save')).toBeNull();
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(screen.queryByText('Add photos')).toBeNull();
    expect(screen.queryByText('Link note')).toBeNull();
    expect(screen.queryByText('Link document')).toBeNull();
    expect(screen.getByText('Delete task')).toBeOnTheScreen();
  });

  it('closes a completed task', async () => {
    await open({ open: false, completedAt: 1_796_904_000, completedBy: null });
    await act(async () => {
      fireEvent.press(screen.getByText('Close'));
    });
    expect(jest.requireMock('expo-router').router.back).toHaveBeenCalled();
    expect(mockApi.updateTask).not.toHaveBeenCalled();
  });
});
