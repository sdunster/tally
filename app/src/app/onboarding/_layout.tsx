import { Redirect, router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { AddingUnitContext } from '@/join/navigation';
import { pendingJoin } from '@/join/onboarding';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Creating, asking to join, or scanning a code to join a unit. It is the whole app for
// someone in no unit, and a modal over Profile for someone adding another unit.
export default function OnboardingLayout() {
  const c = usePalette();
  const { logout } = useAuth();
  const { units } = useUnits();
  // Whether they already had units when this opened: then it closes back to the app.
  const [adding] = useState(() => units !== null && units.length > 0);

  // Someone with no unit is joined to one (a request approved, found on the next refresh).
  const joined = !adding && units !== null && units.length > 0;
  useEffect(() => {
    if (joined) router.replace('/');
  }, [joined]);

  // They scanned a code before signing in: carry on to joining with it.
  const token = pendingJoin.get();
  if (token) return <Redirect href={{ pathname: '/join', params: { token } }} />;

  return (
    <AddingUnitContext value={adding}>
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen
          name="index"
          options={{
            title: adding ? 'Join or create a unit' : 'Get started',
            headerRight: () =>
              adding ? (
                <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => void logout()} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: c.accent, fontSize: 17 }}>Log out</Text>
                </Pressable>
              ),
          }}
        />
        <Stack.Screen name="create" options={{ title: 'Create a unit' }} />
        <Stack.Screen name="request" options={{ title: 'Request to join' }} />
        <Stack.Screen name="waiting" options={{ title: 'Waiting for approval' }} />
        <Stack.Screen name="scan" options={{ title: 'Scan a QR code' }} />
      </Stack>
    </AddingUnitContext>
  );
}
