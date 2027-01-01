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

// Each app's main screen (and More) has the profile button on the right, unless it puts
// a button of its own there, such as Add. Other screens leave it out: they're a step into
// an app, and their header has room for the title.
const MAIN_SCREEN = { headerRight: () => <ProfileButton /> };

// How a screen that opens both from a card and from a modal is shown: as a modal over a
// modal (its opener passes `sheet: '1'`), else pushed as a card. Native stacks can't push a
// card onto a modal, and leaving it to the router is deprecated.
function presentation(route: { params?: object }): 'modal' | 'card' {
  return (route.params as { sheet?: string } | undefined)?.sheet === '1' ? 'modal' : 'card';
}

export default function AppsLayout() {
  return (
    <Stack screenOptions={{ headerLargeTitle: true }}>
      <Stack.Screen name="more" options={{ ...MAIN_SCREEN, title: 'More' }} />
      <Stack.Screen name="tab-bar" options={{ headerLargeTitle: false, title: 'Tab Bar' }} />
      <Stack.Screen name="notifications" options={{ headerLargeTitle: false, title: 'Notifications' }} />
      <Stack.Screen
        name="history"
        options={({ route }) => ({ presentation: presentation(route), headerLargeTitle: false, title: 'History' })}
      />
      <Stack.Screen name="signin" options={{ ...MAIN_SCREEN, title: 'Sign in' }} />
      <Stack.Screen
        name="signin-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Sign in at' }}
      />
      <Stack.Screen name="signout-forgot" options={{ headerLargeTitle: false, title: 'Sign out' }} />
      <Stack.Screen name="signout-category" options={{ headerLargeTitle: false, title: 'What did you do?' }} />
      <Stack.Screen name="signout-confirm" options={{ headerLargeTitle: false, title: 'Confirm' }} />
      <Stack.Screen name="contacts" options={{ ...MAIN_SCREEN, title: 'Contacts' }} />
      <Stack.Screen name="contact" options={{ headerLargeTitle: false, title: 'Contact' }} />
      <Stack.Screen
        name="shared-contact"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Contact' }}
      />
      <Stack.Screen name="tasks" options={{ ...MAIN_SCREEN, title: 'Tasks' }} />
      <Stack.Screen name="task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Task' }} />
      <Stack.Screen
        name="task-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show tasks for' }}
      />
      <Stack.Screen name="task-lists" options={{ headerLargeTitle: false, title: 'Lists' }} />
      <Stack.Screen name="checklists" options={{ ...MAIN_SCREEN, title: 'Checklists' }} />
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
      <Stack.Screen name="readiness" options={{ ...MAIN_SCREEN, title: 'Readiness' }} />
      <Stack.Screen name="readiness-class" options={{ headerLargeTitle: false, title: 'Readiness' }} />
      <Stack.Screen
        name="readiness-check"
        options={{ headerLargeTitle: false, title: 'Readiness', headerBackButtonDisplayMode: 'minimal' }}
      />
      <Stack.Screen name="search" options={{ ...MAIN_SCREEN, title: 'Search' }} />
      <Stack.Screen name="notes" options={{ ...MAIN_SCREEN, title: 'Notes' }} />
      <Stack.Screen name="note-item" options={{ headerLargeTitle: false, title: 'Note' }} />
      <Stack.Screen name="note" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Note' }} />
      <Stack.Screen
        name="note-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show notes for' }}
      />
      <Stack.Screen name="note-folders" options={{ headerLargeTitle: false, title: 'Folders' }} />
      <Stack.Screen name="documents" options={{ ...MAIN_SCREEN, title: 'Documents' }} />
      <Stack.Screen name="document-item" options={{ headerLargeTitle: false, title: 'Document' }} />
      <Stack.Screen name="document" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Document' }} />
      <Stack.Screen
        name="document-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show documents for' }}
      />
      <Stack.Screen name="document-folders" options={{ headerLargeTitle: false, title: 'Folders' }} />
      <Stack.Screen name="documents-deleted" options={{ headerLargeTitle: false, title: 'Recently deleted' }} />
      <Stack.Screen name="photos" options={{ ...MAIN_SCREEN, title: 'Photos' }} />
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
      <Stack.Screen name="map" options={{ ...MAIN_SCREEN, headerLargeTitle: false, title: 'Map' }} />
      <Stack.Screen name="map-pin" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Pin' }} />
      <Stack.Screen
        name="map-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show map for' }}
      />
      <Stack.Screen name="map-layers" options={{ headerLargeTitle: false, title: 'Layers' }} />
      <Stack.Screen name="oncall" options={{ ...MAIN_SCREEN, title: 'On Call' }} />
      <Stack.Screen name="oncall-item" options={{ headerLargeTitle: false, title: 'Role' }} />
      <Stack.Screen name="oncall-role" options={{ presentation: 'modal', headerLargeTitle: false, title: 'Role' }} />
      <Stack.Screen
        name="oncall-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show roles for' }}
      />
      <Stack.Screen name="agendas" options={{ ...MAIN_SCREEN, title: 'Agendas' }} />
      <Stack.Screen name="meeting" options={{ headerLargeTitle: false, title: 'Meeting' }} />
      <Stack.Screen
        name="meeting-edit"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Meeting' }}
      />
      <Stack.Screen name="meeting-minutes" options={{ headerLargeTitle: false, title: 'Minutes' }} />
      <Stack.Screen name="topic-task" options={{ presentation: 'modal', headerLargeTitle: false, title: 'New task' }} />
      <Stack.Screen
        name="agendas-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show agendas for' }}
      />
      <Stack.Screen name="equipment" options={{ ...MAIN_SCREEN, title: 'Equipment' }} />
      <Stack.Screen name="equipment-item" options={{ headerLargeTitle: false, title: 'Equipment' }} />
      <Stack.Screen name="stowed-equipment" options={{ headerLargeTitle: false, title: 'Stowed equipment' }} />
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
      <Stack.Screen name="reservations" options={{ ...MAIN_SCREEN, title: 'Reservations' }} />
      <Stack.Screen
        name="reservation"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Reservation' }}
      />
      <Stack.Screen
        name="reservation-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show reservations for' }}
      />
      <Stack.Screen name="calendar" options={{ ...MAIN_SCREEN, headerLargeTitle: false, title: 'Calendar' }} />
      <Stack.Screen
        name="calendar-event"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Event' }}
      />
      <Stack.Screen
        name="calendar-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Show calendar for' }}
      />
      <Stack.Screen
        name="calendar-calendars"
        options={({ route }) => ({ presentation: presentation(route), headerLargeTitle: false, title: 'Calendars' })}
      />
      <Stack.Screen name="locate" options={{ ...MAIN_SCREEN, title: 'Locate' }} />
      <Stack.Screen
        name="locate-select"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Share with' }}
      />
      <Stack.Screen name="wifi" options={{ ...MAIN_SCREEN, title: 'WiFi' }} />
      <Stack.Screen name="wifi-network" options={{ headerLargeTitle: false, title: 'WiFi' }} />
      <Stack.Screen name="hike" options={{ ...MAIN_SCREEN, headerLargeTitle: false, title: 'Hike tracker' }} />
      <Stack.Screen
        name="hike-setup"
        options={{ presentation: 'modal', headerLargeTitle: false, title: 'Lap and targets' }}
      />
      <Stack.Screen name="units" options={{ ...MAIN_SCREEN, title: 'Units' }} />
      <Stack.Screen name="unit" options={{ headerLargeTitle: false, title: 'Unit' }} />
      <Stack.Screen name="unit-members" options={{ headerLargeTitle: false, title: 'Members' }} />
    </Stack>
  );
}
