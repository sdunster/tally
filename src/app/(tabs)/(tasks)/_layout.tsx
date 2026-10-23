import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';
import { TasksProvider } from '@/tasks/TasksContext';

export const unstable_settings = { initialRouteName: 'tasks' };

export default function TasksLayout() {
  return (
    <TasksProvider>
      <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
        <Stack.Screen name="tasks" options={{ title: 'Tasks' }} />
        <Stack.Screen name="task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Task' }} />
        <Stack.Screen
          name="task-select"
          options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show tasks for' }}
        />
        <Stack.Screen name="task-lists" options={{ headerLargeTitle: false, title: 'Lists' }} />
      </Stack>
    </TasksProvider>
  );
}
