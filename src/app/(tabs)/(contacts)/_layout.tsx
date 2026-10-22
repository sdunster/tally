import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';

export default function ContactsLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
      <Stack.Screen name="contacts" options={{ title: 'Contacts' }} />
    </Stack>
  );
}
