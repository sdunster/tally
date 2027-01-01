import { router } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { use, useEffect, type ReactNode } from 'react';
import { Text } from 'react-native';

import RootLayout from '@/app/_layout';
import Index from '@/app/index';
import Join from '@/app/join';
import OnboardingLayout from '@/app/onboarding/_layout';
import ReadinessLinkScreen from '@/app/readiness/[classId]';
import Stuck from '@/app/stuck';
import { pendingReadiness } from '@/readiness/link';

import { useRefreshWhileVisible } from '../hooks';
import { AddingUnitContext, useLeaveOnboarding } from '../navigation';
import { pendingJoin } from '../onboarding';

// Who is signed in and their units, changed by `set` below.
type Session = { status: 'loading' | 'signedIn' | 'signedOut'; units: { id: string }[] | null };
const mockSession = {
  now: { status: 'signedOut', units: null } as Session,
  listeners: new Set<() => void>(),
};
function mockUseSession(): Session {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  // eslint-disable-next-line react-hooks/rules-of-hooks -- jest.mock needs the `mock` prefix
  return useSyncExternalStore(
    (listener) => {
      mockSession.listeners.add(listener);
      return () => mockSession.listeners.delete(listener);
    },
    () => mockSession.now,
  );
}
function mockPass({ children }: { children: ReactNode }) {
  return children;
}

jest.mock('@/auth/AuthContext', () => ({
  AuthProvider: mockPass,
  useAuth: () => ({ status: mockUseSession().status, login: jest.fn(), logout: jest.fn(), onboarding: [] }),
}));
jest.mock('@/units/UnitsContext', () => ({
  UnitsProvider: mockPass,
  useUnits: () => ({ units: mockUseSession().units, reloadCount: jest.fn() }),
}));
jest.mock('@/join/hooks', () => ({ ...jest.requireActual('@/join/hooks'), useJoinApi: () => mockJoinApi }));
const mockJoinApi = { joinCodePreview: () => new Promise(() => {}) };
jest.mock('expo-sqlite', () => ({ SQLiteProvider: mockPass }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('react-native-keyboard-controller', () => ({ KeyboardProvider: mockPass }));
jest.mock('@/contacts/ContactsContext', () => ({ ContactsProvider: mockPass }));
jest.mock('@/contacts/db', () => ({}));
jest.mock('@/instance/InstanceFeaturesContext', () => ({ InstanceFeaturesProvider: mockPass }));
jest.mock('@/locate/LocateContext', () => ({ LocateProvider: mockPass }));
jest.mock('@/locate/sharer', () => ({ stopSharingForSignOut: jest.fn() }));
jest.mock('@/locate/task', () => ({}));
jest.mock('@/notifications/NotificationsContext', () => ({ NotificationsProvider: mockPass }));
jest.mock('@/offline/OfflineContext', () => ({ OfflineProvider: mockPass }));
jest.mock('@/push/handler', () => ({}));
jest.mock('@/push/PushContext', () => ({ PushProvider: mockPass }));
jest.mock('@/sopnotes/SopNotesContext', () => ({ SopNotesProvider: mockPass }));
jest.mock('@/tabs/TabBarContext', () => ({
  TabBarProvider: mockPass,
  useTabBar: () => ({ tabs: [] }),
}));
jest.mock('@/wifi/WifiContext', () => ({ WifiProvider: mockPass }));

const page = (text: string) =>
  function Page() {
    return <Text>{text}</Text>;
  };
const onboarding = { leave: (_unitName: string) => {} };
const refresh = jest.fn();
function OnboardingHome() {
  const leave = useLeaveOnboarding();
  useEffect(() => {
    onboarding.leave = leave;
  }, [leave]);
  useRefreshWhileVisible(refresh);
  return <Text>{use(AddingUnitContext) ? 'Adding a unit' : 'Get started'}</Text>;
}

const UNIT = [{ id: 'u1' }];
let warn: jest.SpyInstance;
let app: Awaited<ReturnType<typeof renderRouter>>;

async function open(session: Session, initialUrl = '/') {
  mockSession.now = session;
  app = await renderRouter(
    {
      _layout: RootLayout,
      index: Index,
      '(tabs)/_layout': { default: jest.requireActual('expo-router').Slot },
      '(tabs)/feed': page('App'),
      '(tabs)/(more)/more': page('App'),
      '(tabs)/(more)/readiness-class': page('Checks'),
      'profile/_layout': { default: jest.requireActual('expo-router').Slot },
      'profile/index': page('Profile'),
      'unit-welcome': page('Welcome'),
      'onboarding/_layout': OnboardingLayout,
      'onboarding/index': OnboardingHome,
      'onboarding/create': page('Create'),
      'onboarding/request': page('Request'),
      'onboarding/waiting': page('Waiting'),
      'onboarding/scan': page('Scan'),
      'sign-in': page('Sign in'),
      join: Join,
      'readiness/[classId]': ReadinessLinkScreen,
      stuck: Stuck,
    },
    { initialUrl },
  );
  await act(async () => {});
}

async function set(session: Session) {
  await act(async () => {
    mockSession.now = session;
    mockSession.listeners.forEach((listener) => listener());
  });
}

const go = (navigate: () => void) => act(async () => navigate());
// The screens on the root stack, from the bottom.
const stack = () => {
  const root = app.getRouterState()!;
  const routes = root.routes[0].name === '__root' ? root.routes[0].state!.routes : root.routes;
  return routes.map((r) => r.name.replace(/\/index$/, ''));
};

beforeEach(() => {
  pendingJoin.set(null);
  pendingReadiness.set(null);
  refresh.mockClear();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  // Links in `redirectTo` are deprecated, and say so here.
  expect(warn.mock.calls.filter(([message]) => String(message).includes('redirectTo'))).toEqual([]);
  jest.restoreAllMocks();
});

describe('the root layout', () => {
  it('opens the app on signing in, and sign-in on signing out', async () => {
    await open({ status: 'signedOut', units: null });
    expect(stack()).toEqual(['sign-in']);

    await set({ status: 'signedIn', units: UNIT });
    expect(stack()).toEqual(['(tabs)']);

    await go(() => router.push('/profile'));
    expect(stack()).toEqual(['(tabs)', 'profile']);
    await set({ status: 'signedOut', units: null });
    expect(stack()).toEqual(['sign-in']);
  });

  it('opens the app for someone already signed in', async () => {
    await open({ status: 'loading', units: null });
    await set({ status: 'signedIn', units: UNIT });
    expect(stack()).toEqual(['(tabs)']);
  });

  it('swaps onboarding for the app when someone’s first unit loads', async () => {
    await open({ status: 'signedOut', units: null });
    // Their units load after signing in, so the app shows first.
    await set({ status: 'signedIn', units: null });
    await set({ status: 'signedIn', units: [] });
    expect(stack()).toEqual(['onboarding']);
    // Looks for an approved request as soon as it shows.
    expect(refresh).toHaveBeenCalledTimes(1);

    await go(() => router.push('/onboarding/create'));
    const replace = jest.spyOn(router, 'replace');
    await set({ status: 'signedIn', units: UNIT });
    await go(() => onboarding.leave('Kiama'));
    expect(stack()).toEqual(['(tabs)']);
    // Straight to the first tab: by way of `/`, a blank screen would slide in before it.
    expect(replace.mock.calls).toEqual([['/(tabs)/(more)/more']]);
  });

  it('closes back to the app after adding a unit from Profile', async () => {
    await open({ status: 'signedIn', units: UNIT });
    await go(() => router.push('/profile'));
    await go(() => router.push('/onboarding'));
    expect(stack()).toEqual(['(tabs)', 'profile', 'onboarding']);

    await set({ status: 'signedIn', units: [...UNIT, { id: 'u2' }] });
    await go(() => onboarding.leave('Kiama'));
    expect(stack()).toEqual(['(tabs)', 'unit-welcome']);
  });

  it('opens onboarding for someone already signed in with no unit', async () => {
    await open({ status: 'signedIn', units: [] });
    expect(stack()).toEqual(['onboarding']);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('goes to onboarding when someone’s last unit goes', async () => {
    await open({ status: 'signedIn', units: UNIT });
    await go(() => router.push('/profile'));
    await set({ status: 'signedIn', units: [] });
    expect(stack()).toEqual(['onboarding']);
    await go(() => router.push('/profile'));
    expect(stack()).not.toContain('profile');
  });

  it('turns adding a unit into onboarding when their last unit goes', async () => {
    await open({ status: 'signedIn', units: UNIT });
    await go(() => router.push('/profile'));
    await go(() => router.push('/onboarding'));
    expect(screen.getByText('Adding a unit')).toBeTruthy();
    await set({ status: 'signedIn', units: [] });
    expect(stack()).toEqual(['onboarding']);
    // Nothing is left beneath for it to close back to.
    expect(screen.getByText('Get started')).toBeTruthy();

    await set({ status: 'signedIn', units: UNIT });
    await go(() => onboarding.leave('Kiama'));
    expect(stack()).toEqual(['(tabs)']);
  });

  it('opens a vehicle’s QR code on its checks', async () => {
    await open({ status: 'signedIn', units: UNIT }, '/readiness/hcv?id=SES59S');
    expect(screen.getByText('Checks')).toBeTruthy();
    expect(app.getSearchParams()).toMatchObject({ classId: 'hcv', id: 'SES59S' });
  });

  it.each([
    ['has units', UNIT],
    ['has none', []],
  ])('remembers a vehicle’s QR code while someone who %s signs in', async (_, units) => {
    await open({ status: 'signedOut', units: null }, '/readiness/hcv?id=SES59S');
    expect(stack()).toEqual(['sign-in']);

    await set({ status: 'signedIn', units });
    if (units.length === 0) expect(stack()).toEqual(['onboarding']);
    await set({ status: 'signedIn', units: UNIT });
    expect(screen.getByText('Checks')).toBeTruthy();
    expect(app.getSearchParams()).toMatchObject({ classId: 'hcv', id: 'SES59S' });
  });

  it('opens a join link over the app', async () => {
    await open({ status: 'signedIn', units: UNIT });
    await go(() => router.push('/join?token=abcd1234'));
    expect(stack()).toEqual(['(tabs)', 'join']);
    await go(() => router.back());
    expect(stack()).toEqual(['(tabs)']);
  });

  it.each([
    ['has units', UNIT],
    ['has none', []],
  ])('remembers a join link while someone who %s signs in', async (_, units) => {
    await open({ status: 'signedOut', units: null }, '/join?token=abcd1234');
    expect(stack()).toEqual(['sign-in']);
    expect(pendingJoin.get()).toBe('abcd1234');

    await set({ status: 'signedIn', units });
    expect(stack().at(-1)).toBe('join');
    expect(app.getSearchParams()).toMatchObject({ token: 'abcd1234' });

    await set({ status: 'signedIn', units: UNIT });
    if (units.length === 0) expect(stack()).toEqual(['(tabs)']);
  });

  it('sends a link to one of the app’s screens to sign-in when signed out', async () => {
    await open({ status: 'signedOut', units: null }, '/profile');
    expect(stack()).toEqual(['sign-in']);
  });
});
