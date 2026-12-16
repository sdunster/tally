import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';

import { migrate } from '@/contacts/db';
import { useOffline } from '@/offline/OfflineContext';
import { sqliteStore } from '@/offline/store';
import type { ScopeState, StoredRecord, SyncType } from '@/offline/types';
import { testDatabase } from '@/testing/sqlite';

import { SearchScreen } from '../SearchScreen';

let mockDb: SQLiteDatabase;
const mockSelectMap = jest.fn();
const mockSelectDocuments = jest.fn();
let mockChosen: string[] | null = null;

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
const mockFilterUnits = (list: { id: string }[]) =>
  mockChosen ? list.filter((u) => mockChosen?.includes(u.id)) : list;
jest.mock('@/units/UnitsContext', () => ({ useUnits: () => ({ filterUnits: mockFilterUnits }) }));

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
    mockDb = testDatabase();
    await migrate(mockDb);
    const store = sqliteStore(mockDb);
    const write = (state: ScopeState, upserts: StoredRecord[]) =>
      store.writePage({ scope: state.scope, upserts, removed: [], generation: 1, state });
    await write(scope('L1', 'Kiama', 1), KIAMA);
    await write(scope('L2', 'Berry', 1), BERRY);
  });

  async function show({ lastSyncedAt = Date.now() as number | null } = {}) {
    const scopes = [scope('L1', 'Kiama', lastSyncedAt), scope('L2', 'Berry', lastSyncedAt)];
    jest.mocked(useOffline).mockReturnValue({ version: 1, status: { scopes, lastSyncedAt } } as never);
    await render(<SearchScreen />);
  }
  async function search(text: string) {
    await fireEvent.changeText(screen.getByLabelText('Search Tally'), text);
  }

  it('says what it covers before and after finding nothing', async () => {
    await show();
    expect(screen.getByText(/Tasks, calendar events.*aren’t searched yet/)).toBeOnTheScreen();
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

  it('leaves out units not chosen in Profile', async () => {
    mockChosen = ['L2'];
    await show();
    await search('flood');
    expect(await screen.findByText('Flood list 0')).toBeOnTheScreen();
    expect(screen.queryByText('Flood pump')).toBeNull();
  });
});
