import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';
import { NotesProvider } from '@/notes/NotesContext';

export default function MoreLayout() {
  return (
    <NotesProvider>
      <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
        <Stack.Screen name="more" options={{ title: 'More' }} />
        <Stack.Screen name="notes" options={{ title: 'Notes' }} />
        <Stack.Screen name="note" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Note' }} />
        <Stack.Screen
          name="note-select"
          options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show notes for' }}
        />
        <Stack.Screen name="note-folders" options={{ headerLargeTitle: false, title: 'Folders' }} />
        <Stack.Screen name="oncall" options={{ title: 'On Call' }} />
        <Stack.Screen name="oncall-role" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Role' }} />
        <Stack.Screen
          name="oncall-select"
          options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show roles for' }}
        />
      </Stack>
    </NotesProvider>
  );
}
