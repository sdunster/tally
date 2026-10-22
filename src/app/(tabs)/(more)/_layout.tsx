import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';

export default function MoreLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
      <Stack.Screen name="more" options={{ title: 'More' }} />
    </Stack>
  );
}
