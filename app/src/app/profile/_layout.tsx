import { router, Stack } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { usePalette } from '@/theme/useTheme';

// Opening a screen here from elsewhere (a note's editor returning to Unit Settings) puts
// Profile under it, so it has a way back and a Done button.
export const unstable_settings = { anchor: 'index' };

// Profile is a modal with its own stack, so settings such as Units open inside it.
export default function ProfileLayout() {
  const c = usePalette();
  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{
          title: 'Profile',
          headerRight: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="details" options={{ title: 'My Details' }} />
      <Stack.Screen name="units" options={{ title: 'Units' }} />
      <Stack.Screen name="unit-sop" options={{ title: 'Unit Settings' }} />
      <Stack.Screen name="members" options={{ title: 'Members' }} />
      <Stack.Screen name="join-code" options={{ title: 'Join QR code' }} />
      <Stack.Screen name="passkeys" options={{ title: 'Passkeys' }} />
      <Stack.Screen name="devices" options={{ title: 'Signed-in Devices' }} />
      <Stack.Screen name="delete-account" options={{ title: 'Delete Account' }} />
    </Stack>
  );
}
