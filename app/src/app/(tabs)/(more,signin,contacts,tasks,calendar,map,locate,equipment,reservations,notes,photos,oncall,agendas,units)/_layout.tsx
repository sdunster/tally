import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { ProfileButton } from '@/components/ProfileButton';

// Every app's screens, shared by More and by each app's own tab group: an app in the tab
// bar gets a stack of its own, starting on the screen named after its group, and the same
// screens open on top of More otherwise. Each group in this folder's name needs an app in
// src/apps/registry.ts with that id and a screen of the same name, and an anchor below.
//
// The anchors tell each group's stack where to start: More for `(more)`, and the app's own
// screen for each of the others.
export const unstable_settings = {
  anchor: 'more',
  signin: { anchor: 'signin' },
  contacts: { anchor: 'contacts' },
  tasks: { anchor: 'tasks' },
  calendar: { anchor: 'calendar' },
  map: { anchor: 'map' },
  locate: { anchor: 'locate' },
  equipment: { anchor: 'equipment' },
  reservations: { anchor: 'reservations' },
  notes: { anchor: 'notes' },
  photos: { anchor: 'photos' },
  oncall: { anchor: 'oncall' },
  agendas: { anchor: 'agendas' },
  units: { anchor: 'units' },
};

export default function AppsLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
      <Stack.Screen name="more" options={{ title: 'More' }} />
      <Stack.Screen name="tab-bar" options={{ headerLargeTitle: false, title: 'Tab Bar' }} />
      <Stack.Screen name="notifications" options={{ headerLargeTitle: false, title: 'Notifications' }} />
      <Stack.Screen name="history" options={{ headerLargeTitle: false, title: 'History' }} />
      <Stack.Screen name="signin" options={{ title: 'Sign in' }} />
      <Stack.Screen
        name="signin-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Sign in at' }}
      />
      <Stack.Screen name="signout-forgot" options={{ headerLargeTitle: false, title: 'Sign out' }} />
      <Stack.Screen name="signout-category" options={{ headerLargeTitle: false, title: 'What did you do?' }} />
      <Stack.Screen name="signout-confirm" options={{ headerLargeTitle: false, title: 'Confirm' }} />
      <Stack.Screen name="contacts" options={{ title: 'Contacts' }} />
      <Stack.Screen name="contact" options={{ headerLargeTitle: false, title: 'Contact' }} />
      <Stack.Screen
        name="shared-contact"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Contact' }}
      />
      <Stack.Screen name="tasks" options={{ title: 'Tasks' }} />
      <Stack.Screen name="task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Task' }} />
      <Stack.Screen
        name="task-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show tasks for' }}
      />
      <Stack.Screen name="task-lists" options={{ headerLargeTitle: false, title: 'Lists' }} />
      <Stack.Screen name="checklists" options={{ title: 'Checklists' }} />
      <Stack.Screen name="checklist" options={{ headerLargeTitle: false, title: 'Checklist' }} />
      <Stack.Screen name="checklist-run" options={{ headerLargeTitle: false, title: 'Checklist' }} />
      <Stack.Screen
        name="checklist-edit"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Checklist' }}
      />
      <Stack.Screen
        name="checklists-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show checklists for' }}
      />
      <Stack.Screen name="notes" options={{ title: 'Notes' }} />
      <Stack.Screen name="note-item" options={{ headerLargeTitle: false, title: 'Note' }} />
      <Stack.Screen name="note" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Note' }} />
      <Stack.Screen
        name="note-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show notes for' }}
      />
      <Stack.Screen name="note-folders" options={{ headerLargeTitle: false, title: 'Folders' }} />
      <Stack.Screen name="photos" options={{ title: 'Photos' }} />
      <Stack.Screen
        name="photos-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show photos for' }}
      />
      <Stack.Screen
        name="photo"
        // On iOS it's a push, for the zoom out of the grid and the native bottom toolbar.
        options={
          Platform.OS === 'ios'
            ? { headerShown: false, title: 'Photo' }
            : { presentation: 'transparentModal', animation: 'fade', headerShown: false, title: 'Photo' }
        }
      />
      <Stack.Screen
        name="attached-photo"
        options={{ presentation: 'transparentModal', animation: 'fade', headerShown: false, title: 'Photo' }}
      />
      <Stack.Screen name="map" options={{ headerLargeTitle: false, title: 'Map' }} />
      <Stack.Screen name="map-pin" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Pin' }} />
      <Stack.Screen
        name="map-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show map for' }}
      />
      <Stack.Screen name="map-layers" options={{ headerLargeTitle: false, title: 'Layers' }} />
      <Stack.Screen name="oncall" options={{ title: 'On Call' }} />
      <Stack.Screen name="oncall-item" options={{ headerLargeTitle: false, title: 'Role' }} />
      <Stack.Screen name="oncall-role" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Role' }} />
      <Stack.Screen
        name="oncall-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show roles for' }}
      />
      <Stack.Screen name="agendas" options={{ title: 'Agendas' }} />
      <Stack.Screen name="meeting" options={{ headerLargeTitle: false, title: 'Meeting' }} />
      <Stack.Screen
        name="meeting-edit"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Meeting' }}
      />
      <Stack.Screen name="meeting-minutes" options={{ headerLargeTitle: false, title: 'Minutes' }} />
      <Stack.Screen name="topic" options={{ headerLargeTitle: false, title: 'Topic' }} />
      <Stack.Screen name="topic-edit" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Topic' }} />
      <Stack.Screen name="topic-task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'New task' }} />
      <Stack.Screen
        name="agendas-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show agendas for' }}
      />
      <Stack.Screen name="equipment" options={{ title: 'Equipment' }} />
      <Stack.Screen name="equipment-item" options={{ headerLargeTitle: false, title: 'Equipment' }} />
      <Stack.Screen
        name="equipment-edit"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Equipment' }}
      />
      <Stack.Screen name="equipment-log" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Log' }} />
      <Stack.Screen
        name="equipment-task"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Add a task' }}
      />
      <Stack.Screen
        name="equipment-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show equipment for' }}
      />
      <Stack.Screen name="reservations" options={{ title: 'Reservations' }} />
      <Stack.Screen
        name="reservation"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Reservation' }}
      />
      <Stack.Screen
        name="reservation-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show reservations for' }}
      />
      <Stack.Screen name="calendar" options={{ headerLargeTitle: false, title: 'Calendar' }} />
      <Stack.Screen
        name="calendar-event"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Event' }}
      />
      <Stack.Screen
        name="calendar-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show calendar for' }}
      />
      <Stack.Screen name="calendar-calendars" options={{ headerLargeTitle: false, title: 'Calendars' }} />
      <Stack.Screen name="locate" options={{ title: 'Locate' }} />
      <Stack.Screen
        name="locate-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Share with' }}
      />
      <Stack.Screen name="wifi" options={{ title: 'WiFi' }} />
      <Stack.Screen name="wifi-network" options={{ headerLargeTitle: false, title: 'WiFi' }} />
      <Stack.Screen name="hike" options={{ headerLargeTitle: false, title: 'Hike tracker' }} />
      <Stack.Screen
        name="hike-setup"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Lap and targets' }}
      />
      <Stack.Screen name="units" options={{ title: 'Units' }} />
      <Stack.Screen name="unit" options={{ headerLargeTitle: false, title: 'Unit' }} />
      <Stack.Screen name="unit-members" options={{ headerLargeTitle: false, title: 'Members' }} />
    </Stack>
  );
}
