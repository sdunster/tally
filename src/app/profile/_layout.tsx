import { router, Stack } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { usePalette } from '@/theme/useTheme';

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
      <Stack.Screen name="passkeys" options={{ title: 'Passkeys' }} />
      <Stack.Screen name="devices" options={{ title: 'Signed-in Devices' }} />
    </Stack>
  );
}
