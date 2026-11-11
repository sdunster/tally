// First, so it sees every request. Does nothing unless EXPO_PUBLIC_NET_TELEMETRY_URL is set.
import '@/dev/netTelemetry';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { ContactsProvider } from '@/contacts/ContactsContext';
import { DATABASE_NAME, DATABASE_OPTIONS, migrate } from '@/contacts/db';
import { InstanceFeaturesProvider } from '@/instance/InstanceFeaturesContext';
import { needsOnboarding } from '@/join/onboarding';
import { LocateProvider } from '@/locate/LocateContext';
import { screenshotRoute } from '@/mocks/screenshots';
import '@/locate/task';
import { NotificationsProvider } from '@/notifications/NotificationsContext';
import { SopNotesProvider } from '@/sopnotes/SopNotesContext';
import { TabBarProvider } from '@/tabs/TabBarContext';
import { dark, light } from '@/theme/colors';
import { UnitsProvider, useUnits } from '@/units/UnitsContext';
import { WifiProvider } from '@/wifi/WifiContext';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { status, login } = useAuth();
  const { units } = useUnits();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
    if (status === 'signedOut' && screenshotRoute) login();
  }, [status, login]);

  // Keep the native splash up while the stored session is restored.
  if (status === 'loading') return null;

  const signedIn = status === 'signedIn';
  // Someone in no unit gets the onboarding screens instead of the apps. It is also opened
  // from Profile by people who have units (to join or create another), so it stays
  // available whenever signed in; only the apps are withheld.
  const onboarding = needsOnboarding(signedIn, units);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn && !onboarding}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="onboarding" options={{ presentation: onboarding ? 'card' : 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      {/* A join link, signed in or out: signed out it remembers the code and goes to sign-in. */}
      <Stack.Screen name="join" />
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
              <SQLiteProvider databaseName={DATABASE_NAME} options={DATABASE_OPTIONS} onInit={migrate}>
                <ContactsProvider>
                  <UnitsProvider>
                    <LocateProvider>
                      <TabBarProvider>
                        <WifiProvider>
                          <NotificationsProvider>
                            <SopNotesProvider>
                              <RootStack />
                            </SopNotesProvider>
                          </NotificationsProvider>
                        </WifiProvider>
                      </TabBarProvider>
                    </LocateProvider>
                  </UnitsProvider>
                </ContactsProvider>
              </SQLiteProvider>
            </InstanceFeaturesProvider>
          </AuthProvider>
          <StatusBar style="auto" />
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
