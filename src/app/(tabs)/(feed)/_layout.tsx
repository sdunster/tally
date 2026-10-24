import { Stack } from 'expo-router';

import { NotificationsButton } from '@/components/NotificationsButton';
import { ProfileButton } from '@/components/ProfileButton';

export default function FeedLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
      <Stack.Screen name="index" options={{ title: 'Feed', headerLeft: () => <NotificationsButton /> }} />
      <Stack.Screen name="notifications" options={{ headerLargeTitle: false, title: 'Notifications' }} />
    </Stack>
  );
}
