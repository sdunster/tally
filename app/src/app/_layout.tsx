// First, so it sees every request. Does nothing unless EXPO_PUBLIC_NET_TELEMETRY_URL is set.
import '@/dev/netTelemetry';

import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { ContactsProvider } from '@/contacts/ContactsContext';
import { DATABASE_NAME, migrate } from '@/contacts/db';
import { InstanceFeaturesProvider } from '@/instance/InstanceFeaturesContext';
import { enterApp } from '@/join/navigation';
import { needsOnboarding } from '@/join/onboarding';
import { LocateProvider } from '@/locate/LocateContext';
import { screenshotRoute } from '@/mocks/screenshots';
import '@/locate/task';
import { NotificationsProvider } from '@/notifications/NotificationsContext';
import { OfflineProvider } from '@/offline/OfflineContext';
import '@/push/handler';
import { PushProvider } from '@/push/PushContext';
import { SopNotesProvider } from '@/sopnotes/SopNotesContext';
import { pendingReadiness, readinessHref } from '@/readiness/link';
import { homeHref } from '@/tabs/home';
import { TabBarProvider, useTabBar } from '@/tabs/TabBarContext';
import { dark, light } from '@/theme/colors';
import { UnitsProvider, useUnits } from '@/units/UnitsContext';
import { WifiProvider } from '@/wifi/WifiContext';

SplashScreen.preventAutoHideAsync();

const APP_SCREENS = new Set(['index', '(tabs)', 'profile']);

// Whether onboarding sits over one of the app's screens in the root stack.
function openedOverApp(state: { routes: readonly { name: string }[] } | undefined): boolean {
  const routes = state?.routes ?? [];
  const at = routes.findIndex((r) => r.name === 'onboarding');
  return routes.slice(0, at === -1 ? routes.length : at).some((r) => APP_SCREENS.has(r.name));
}

function RootStack() {
  const { status, login } = useAuth();
  const { units } = useUnits();
  const { tabs } = useTabBar();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
    if (status === 'signedOut' && screenshotRoute) login();
  }, [status, login]);

  const signedIn = status === 'signedIn';
  // Someone in no unit gets the onboarding screens instead of the apps. It is also opened
  // from Profile by people who have units (to join or create another), so it stays
  // available whenever signed in; only the apps are withheld.
  const onboarding = needsOnboarding(signedIn, units);

  // Their first unit loaded, whether made, joined with a code or a request approved: swap
  // whatever onboarding left on the stack for the app. Only here, so it happens once.
  const wasOnboarding = useRef(onboarding);
  const hasUnit = signedIn && units !== null && units.length > 0;
  useEffect(() => {
    if (wasOnboarding.current && hasUnit) {
      enterApp(homeHref(tabs));
      // A vehicle's code they scanned before they could use it opens over the app.
      const vehicle = pendingReadiness.get();
      if (vehicle) router.push(readinessHref(vehicle));
    }
    wasOnboarding.current = onboarding;
  }, [onboarding, hasUnit, tabs]);

  // Keep the native splash up while the stored session is restored.
  if (status === 'loading') return null;

  // Each group names the screen of this stack that replaces a withheld one, which leaves the
  // stack as soon as its guard fails. Without a name Expo Router falls back to the first
  // unguarded route by file name, which is `join`: with no token, a dead end. Not a link
  // (`/sign-in`): those are deprecated.
  const home = onboarding ? 'onboarding' : 'index';
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn && !onboarding} redirectTo={signedIn ? 'onboarding' : 'sign-in'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
        <Stack.Screen name="unit-welcome" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn} redirectTo="sign-in">
        {/* A modal when opened over the app (from Profile), else the whole app. Not from
            `onboarding`: that turns false when the first unit loads, while this screen is
            still open, and the app would replace it inside a modal. */}
        <Stack.Screen
          name="onboarding"
          options={({ navigation }) => ({
            presentation: openedOverApp(navigation.getState()) ? 'modal' : 'card',
          })}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo={home}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      {/* A join link, signed in or out: signed out it remembers the code and goes to sign-in. */}
      <Stack.Screen name="join" />
      {/* A vehicle's readiness QR code, signed in or out, which goes on to its checks. */}
      <Stack.Screen name="readiness/[classId]" />
      {/* Where a wrong turn ends up: explains, and offers a way out. */}
      <Stack.Screen name="stuck" />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const palette = scheme === 'dark' ? dark : light;
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.accent,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ThemeProvider value={theme}>
          <AuthProvider>
            <InstanceFeaturesProvider>
              <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrate}>
                <OfflineProvider>
                  <ContactsProvider>
                    <UnitsProvider>
                      <LocateProvider>
                        <TabBarProvider>
                          <WifiProvider>
                            <NotificationsProvider>
                              <PushProvider>
                                <SopNotesProvider>
                                  <RootStack />
                                </SopNotesProvider>
                              </PushProvider>
                            </NotificationsProvider>
                          </WifiProvider>
                        </TabBarProvider>
                      </LocateProvider>
                    </UnitsProvider>
                  </ContactsProvider>
                </OfflineProvider>
              </SQLiteProvider>
            </InstanceFeaturesProvider>
          </AuthProvider>
          <StatusBar style="auto" />
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
