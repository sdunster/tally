import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';

export default function FeedLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
      <Stack.Screen name="index" options={{ title: 'Feed' }} />
    </Stack>
  );
}
