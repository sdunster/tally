import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, Text, useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { ContactsProvider } from '@/contacts/ContactsContext';
import { DATABASE_NAME, DATABASE_OPTIONS, migrate } from '@/contacts/db';
import { dark, light } from '@/theme/colors';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);

  // Keep the native splash up while the stored session is restored.
  if (status === 'loading') return null;

  const signedIn = status === 'signedIn';
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="profile"
          options={{
            presentation: 'modal',
            headerShown: true,
            title: 'Profile',
            headerRight: () => (
              <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
                <Text style={{ color: light.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
              </Pressable>
            ),
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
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
    <ThemeProvider value={theme}>
      <AuthProvider>
        <SQLiteProvider databaseName={DATABASE_NAME} options={DATABASE_OPTIONS} onInit={migrate}>
          <ContactsProvider>
            <RootStack />
          </ContactsProvider>
        </SQLiteProvider>
      </AuthProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
