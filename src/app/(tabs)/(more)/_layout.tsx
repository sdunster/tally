import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';
import { NotesProvider } from '@/notes/NotesContext';
import { TasksProvider } from '@/tasks/TasksContext';

export default function MoreLayout() {
  return (
    <TasksProvider>
      <NotesProvider>
        <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
          <Stack.Screen name="more" options={{ title: 'More' }} />
          <Stack.Screen name="tasks" options={{ title: 'Tasks' }} />
          <Stack.Screen name="task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Task' }} />
          <Stack.Screen
            name="task-select"
            options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show tasks for' }}
          />
          <Stack.Screen name="task-lists" options={{ headerLargeTitle: false, title: 'Lists' }} />
          <Stack.Screen name="notes" options={{ title: 'Notes' }} />
          <Stack.Screen name="note" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Note' }} />
          <Stack.Screen
            name="note-select"
            options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show notes for' }}
          />
          <Stack.Screen name="note-folders" options={{ headerLargeTitle: false, title: 'Folders' }} />
        </Stack>
      </NotesProvider>
    </TasksProvider>
  );
}
