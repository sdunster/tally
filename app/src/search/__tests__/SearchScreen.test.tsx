import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/contacts/db';
import { useOffline } from '@/offline/OfflineContext';
import { sqliteStore } from '@/offline/store';
import type { ScopeState, StoredRecord, SyncType } from '@/offline/types';
import { testDatabase } from '@/testing/sqlite';

import { SearchScreen } from '../SearchScreen';
import type { ServerGroup, ServerResult, ServerType } from '../server';

let mockDb: SQLiteDatabase;
const mockSelectMap = jest.fn();
const mockSelectDocuments = jest.fn();
let mockChosen: string[] | null = null;
const mockRequest = jest.fn();

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/offline/OfflineContext', () => ({ useOffline: jest.fn() }));
jest.mock('@/contacts/ContactsContext', () => ({ useContactsSync: () => ({ version: 1 }) }));
jest.mock('@/instance/InstanceFeaturesContext', () => ({ useInstanceFeatures: () => ({ notesRetired: false }) }));
jest.mock('@/map/MapContext', () => ({ useMapSelect: () => mockSelectMap }));
jest.mock('@/documents/DocumentsContext', () => ({ useDocumentsSelect: () => mockSelectDocuments }));
jest.mock('@/components/KeyboardAwareScrollView', () => {
  const { ScrollView } = jest.requireActual('react-native');
  return { renderKeyboardAwareScrollView: (props: object) => <ScrollView {...props} /> };
});
const mockFilterUnits = (list: { id: string }[] | null) =>
  list && mockChosen ? list.filter((u) => mockChosen?.includes(u.id)) : list;
const mockUnits = [
  { id: 'L1', name: 'Kiama' },
  { id: 'L2', name: 'Berry' },
];
jest.mock('@/units/UnitsContext', () => ({
  useUnits: () => ({ units: mockUnits, filterUnits: mockFilterUnits }),
  useFilteredUnits: (list: { id: string }[] | null) => mockFilterUnits(list),
}));
const mockAuth = { getAccessToken: async () => 'token' };
jest.mock('@/auth/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('@/api/graphql', () => ({ createGraphQLRequest: () => mockRequest }));
jest.mock('@/mocks/search', () => ({ mockSearchApi: {} }));

const TYPES: ServerType[] = ['TASK', 'CALENDAR_EVENT', 'RESERVATION', 'MEETING', 'AGENDA_ITEM'];
const found = (type: ServerType, id: string, fields: Partial<ServerResult>) => ({
  type,
  id,
  locationId: 'L1',
  title: id,
  context: null,
  excerpt: null,
  done: false,
  startTime: null,
  endTime: null,
  startDate: null,
  endDate: null,
  dueDate: null,
  completedAt: null,
  meetingId: null,
  ...fields,
});
// The server's answer: these groups, and an empty one for each other type asked for.
function answer(groups: Partial<ServerGroup>[] = []) {
  return async (_query: string, { types }: { types: ServerType[] }) => ({
    search: {
      groups: types.map((type) => ({
        type,
        results: [],
        more: false,
        truncated: false,
        ...groups.find((g) => g.type === type),
      })),
    },
  });
}

const record = (type: SyncType, id: string, data: object): StoredRecord => ({ type, id, data: { id, ...data } });
const scope = (id: string, name: string, lastSyncedAt: number | null): ScopeState => ({
  scope: id,
  name,
  types: '',
  cursor: 'c',
  generation: 1,
  snapshotting: false,
  lastSyncedAt,
});

const KIAMA = [
  record('EQUIPMENT', 'e1', { name: 'Flood pump', type: 'TOOL', status: 'IN_SERVICE', description: '' }),
  record('MAP_PIN', 'p1', { title: 'Flood gate', type: 'ACCESS', address: '1 Main St', note: '', layer: null }),
  record('MAP_LAYER', 'l1', { name: 'Flood levels' }),
  record('DOCUMENT_FOLDER', 'f1', { name: 'Flood plans' }),
  record('SHARED_CONTACT', 's1', { name: 'Flood line', description: '', phone: '0242 000 000', email: null }),
];
const BERRY = Array.from({ length: 7 }, (_, i) => record('CHECKLIST', `c${i}`, { name: `Flood list ${i}`, items: [] }));

describe('<SearchScreen />', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockChosen = null;
    mockRequest.mockImplementation(answer());
    mockDb = testDatabase();
    await migrate(mockDb);
    const store = sqliteStore(mockDb);
    const write = (state: ScopeState, upserts: StoredRecord[]) =>
      store.writePage({ scope: state.scope, upserts, removed: [], generation: 1, state });
    await write(scope('L1', 'Kiama', 1), KIAMA);
    await write(scope('L2', 'Berry', 1), BERRY);
  });

  async function show({ lastSyncedAt = Date.now() as number | null, online = true } = {}) {
    const scopes = [scope('L1', 'Kiama', lastSyncedAt), scope('L2', 'Berry', lastSyncedAt)];
    jest.mocked(useOffline).mockReturnValue({ version: 1, online, status: { scopes, lastSyncedAt } } as never);
    await render(<SearchScreen />);
  }
  async function search(text: string) {
    await fireEvent.changeText(screen.getByLabelText('Search Tally'), text);
  }

  it('says what it covers before and after finding nothing', async () => {
    await show();
    expect(screen.getByText(/tasks, calendar events, reservations and agendas when you’re online/)).toBeOnTheScreen();
    expect(screen.getByText(/Photos, checklist results.*aren’t searched yet/)).toBeOnTheScreen();
    expect(screen.getByText(/^Last updated/)).toBeOnTheScreen();
    await search('zebra');
    expect(await screen.findByText('Nothing matches “zebra”.')).toBeOnTheScreen();
    expect(screen.getByText(/aren’t searched yet/)).toBeOnTheScreen();
  });

  it('warns that results may be incomplete until every unit has synced', async () => {
    await show({ lastSyncedAt: null });
    expect(screen.getByText(/results may be incomplete/)).toBeOnTheScreen();
    await search('flood');
    await screen.findByText('Flood pump');
    expect(screen.getByText(/results may be incomplete/)).toBeOnTheScreen();
  });

  it('groups results by type, with whose they are, and shows the rest on request', async () => {
    await show();
    await search('flood');
    expect(await screen.findByText('Flood pump')).toBeOnTheScreen();
    expect(screen.getAllByRole('header').map((h) => h.props.children)).toEqual([
      'Shared contacts',
      'Equipment',
      'Document folders',
      'Checklists',
      'Map pins',
      'Map layers',
    ]);
    expect(screen.getByText('Tool  ·  In service  ·  Kiama')).toBeOnTheScreen();
    expect(screen.queryByText('Flood list 6')).toBeNull();
    await fireEvent.press(screen.getByText('Show all 7'));
    expect(await screen.findByText('Flood list 6')).toBeOnTheScreen();
    expect(screen.queryByText(/Show all/)).toBeNull();
  });

  it('opens each result, choosing its unit first where that’s needed', async () => {
    await show();
    await search('flood');
    await screen.findByText('Flood pump');
    const press = (name: string) => fireEvent.press(screen.getByText(name));
    await press('Flood pump');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/equipment-item', params: { id: 'e1' } });
    await press('Flood gate');
    expect(mockSelectMap).toHaveBeenLastCalledWith('L1', null);
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/map', params: { pin: 'p1' } });
    await press('Flood levels');
    expect(mockSelectMap).toHaveBeenLastCalledWith('L1', 'l1');
    expect(router.push).toHaveBeenLastCalledWith('/map');
    await press('Flood plans');
    expect(mockSelectDocuments).toHaveBeenLastCalledWith('L1', 'f1');
    expect(router.push).toHaveBeenLastCalledWith('/documents');
  });

  it('says which vehicle and locker something is in, and opens it there', async () => {
    const place = (locker: string, quantity: number) => ({ locker, shelf: null, quantity });
    const stowed = (id: string, name: string, equipmentId: string | null, places: object[]) =>
      record('STOWED_ITEM', id, { name, vehicleId: 'truck', category: 'HEIGHTS', notes: '', equipmentId, places });
    await sqliteStore(mockDb).writePage({
      scope: 'L1',
      upserts: [
        record('EQUIPMENT', 'truck', { name: 'KMA48', type: 'VEHICLE', status: 'IN_SERVICE', description: '' }),
        record('EQUIPMENT', 'vortex', { name: 'Vortex', type: 'TOOL', status: 'HAS_ISSUE', description: '' }),
        stowed('s1', 'VORTEX KIT', 'vortex', [place('Locker 6', 1)]),
        stowed('s2', 'VORTEX BAG', null, [place('Locker 2', 3), place('Locker 10', 2)]),
      ],
      removed: [],
      generation: 1,
      state: scope('L1', 'Kiama', 1),
    });
    await show();
    await search('vortex');
    expect(await screen.findByText('Stowed on vehicles')).toBeOnTheScreen();
    expect(screen.getByText('Tool  ·  Has an issue  ·  KMA48, Locker 6  ·  Kiama')).toBeOnTheScreen();
    expect(screen.getByText('KMA48  ·  Locker 2 & 10  ·  Qty 5  ·  Kiama')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('VORTEX BAG'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/stowed-equipment',
      params: { id: 'truck', item: 's2' },
    });
    // One the unit tracks by itself opens its own record.
    await fireEvent.press(screen.getByText('VORTEX KIT'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/equipment-item', params: { id: 'vortex' } });
  });

  it('leaves out units not chosen in Profile', async () => {
    mockChosen = ['L2'];
    await show();
    await search('flood');
    expect(await screen.findByText('Flood list 0')).toBeOnTheScreen();
    expect(screen.queryByText('Flood pump')).toBeNull();
  });

  it('adds what the server finds below the phone’s results, and opens each', async () => {
    const completedAt = Math.floor(new Date(2026, 11, 7, 10).getTime() / 1000);
    mockRequest.mockImplementation(
      answer([
        {
          type: 'TASK',
          results: [found('TASK', 'Clean the flood boat', { done: true, completedAt, context: 'Vehicles' })],
        },
        {
          type: 'AGENDA_ITEM',
          results: [
            found('AGENDA_ITEM', 'Sandbags', {
              meetingId: 'm1',
              context: 'Monthly meeting',
              excerpt: [
                { text: 'after the last ', match: false },
                { text: 'flood', match: true },
              ],
            }),
          ],
        },
      ]),
    );
    await show();
    await search('flood');
    expect(await screen.findByText('Clean the flood boat')).toBeOnTheScreen();
    expect(mockRequest).toHaveBeenCalledWith(expect.stringContaining('search('), {
      locationIds: ['L1', 'L2'],
      text: 'flood',
      types: TYPES,
      limit: 5,
    });
    const headers = screen.getAllByRole('header').map((h) => h.props.children);
    expect(headers.slice(-2)).toEqual(['Tasks', 'Agenda topics']);
    // Matched after runs of spaces become one.
    expect(screen.getByText(/^Completed .*7 Dec( 2026)? · Vehicles · Kiama$/)).toBeOnTheScreen();
    expect(screen.getByText('flood')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Clean the flood boat'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/task', params: { id: 'Clean the flood boat' } });
    await fireEvent.press(screen.getByText('Sandbags'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/meeting', params: { id: 'm1', itemId: 'Sandbags' } });
  });

  it('says the rest can’t be searched offline, without asking', async () => {
    await show({ online: false });
    await search('zebra');
    expect(await screen.findByText('Nothing on this phone matches “zebra”.')).toBeOnTheScreen();
    expect(screen.getByText('Tasks, events and meetings can’t be searched offline.')).toBeOnTheScreen();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('says when the server couldn’t be searched, and tries again', async () => {
    mockRequest.mockRejectedValueOnce(new Error('Request failed (HTTP 502)'));
    await show();
    await search('flood');
    expect(await screen.findByText('Tasks, events and meetings couldn’t be searched.')).toBeOnTheScreen();
    // The phone's own results still show.
    expect(screen.getByText('Flood pump')).toBeOnTheScreen();
    mockRequest.mockImplementation(answer([{ type: 'MEETING', results: [found('MEETING', 'Flood planning', {})] }]));
    await fireEvent.press(screen.getByText('Try Again'));
    expect(await screen.findByText('Flood planning')).toBeOnTheScreen();
    expect(screen.queryByText(/couldn’t be searched/)).toBeNull();
  });

  it('shows all of a type on request, and says when older ones weren’t searched', async () => {
    const tasks = Array.from({ length: 5 }, (_, i) => found('TASK', `Flood task ${i}`, {}));
    mockRequest.mockImplementation(answer([{ type: 'TASK', results: tasks, more: true, truncated: true }]));
    await show();
    await search('flood');
    await screen.findByText('Flood task 0');
    expect(screen.getByText('Only the most recent were searched.')).toBeOnTheScreen();
    mockRequest.mockClear();
    await fireEvent.press(screen.getByLabelText('Show all tasks'));
    await screen.findByText('Flood task 0');
    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ types: ['TASK'], limit: 50 }),
    );
    expect(mockRequest).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ types: TYPES.filter((t) => t !== 'TASK'), limit: 5 }),
    );
  });

  it('doesn’t ask the server about a single character', async () => {
    await show();
    await search('f');
    await screen.findByText('Flood pump');
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(mockRequest).not.toHaveBeenCalled();
  });
});
