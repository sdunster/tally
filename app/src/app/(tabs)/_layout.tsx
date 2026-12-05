import { NativeTabs } from 'expo-router/native-tabs';

import { AgendasProvider } from '@/agendas/AgendasContext';
import { CalendarProvider } from '@/calendar/CalendarContext';
import { ChecklistsProvider } from '@/checklists/ChecklistsContext';
import { DirectoryProvider } from '@/directory/DirectoryContext';
import { EquipmentProvider } from '@/equipment/EquipmentContext';
import { HIDE_FEED } from '@/flags';
import { MapProvider } from '@/map/MapContext';
import { DocumentsProvider } from '@/documents/DocumentsContext';
import { NotesProvider } from '@/notes/NotesContext';
import { OnCallProvider } from '@/oncall/OnCallContext';
import { PhotosProvider } from '@/photos/PhotosContext';
import { PushResponses } from '@/push/PushContext';
import { ReservationsProvider } from '@/reservations/ReservationsContext';
import { SharedContactsProvider } from '@/sharedcontacts/SharedContactsContext';
import { SignInProvider } from '@/signin/SignInContext';
import { useTabBar } from '@/tabs/TabBarContext';
import { TasksProvider } from '@/tasks/TasksContext';
import { usePalette } from '@/theme/useTheme';

export default function TabsLayout() {
  const c = usePalette();
  const { tabs, tabBarHidden } = useTabBar();
  // Read from the device's database at launch, which takes a moment.
  if (!tabs) return null;

  return (
    // Every app can be its own tab or opened from More, so their data lives here, shared by
    // both: two stacks showing Notes, say, see the same notes.
    <SignInProvider>
      <OnCallProvider>
        <AgendasProvider>
          <SharedContactsProvider>
            <TasksProvider>
              <ChecklistsProvider>
                <NotesProvider>
                  <DocumentsProvider>
                    <EquipmentProvider>
                      <ReservationsProvider>
                        <CalendarProvider>
                          <MapProvider>
                            <PhotosProvider>
                              <DirectoryProvider>
                                {/* Opens what a tapped push notification is about. */}
                                <PushResponses />
                                {/* Apps without a trigger here are hidden from the tab bar. */}
                                <NativeTabs tintColor={c.accent} hidden={tabBarHidden}>
                                  <NativeTabs.Trigger name="(feed)" hidden={HIDE_FEED}>
                                    <NativeTabs.Trigger.Icon
                                      sf={{ default: 'newspaper', selected: 'newspaper.fill' }}
                                      md="newspaper"
                                    />
                                    <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
                                  </NativeTabs.Trigger>
                                  {tabs.map((app) => (
                                    <NativeTabs.Trigger key={app.id} name={`(${app.id})`}>
                                      <NativeTabs.Trigger.Icon sf={app.tab!.sf} md={app.tab!.md} />
                                      <NativeTabs.Trigger.Label>{app.name}</NativeTabs.Trigger.Label>
                                    </NativeTabs.Trigger>
                                  ))}
                                  <NativeTabs.Trigger name="(more)">
                                    <NativeTabs.Trigger.Icon sf="square.grid.3x3.fill" md="apps" />
                                    <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
                                  </NativeTabs.Trigger>
                                </NativeTabs>
                              </DirectoryProvider>
                            </PhotosProvider>
                          </MapProvider>
                        </CalendarProvider>
                      </ReservationsProvider>
                    </EquipmentProvider>
                  </DocumentsProvider>
                </NotesProvider>
              </ChecklistsProvider>
            </TasksProvider>
          </SharedContactsProvider>
        </AgendasProvider>
      </OnCallProvider>
    </SignInProvider>
  );
}
