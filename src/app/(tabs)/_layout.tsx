import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { OnCallProvider } from '@/oncall/OnCallContext';
import { usePalette } from '@/theme/useTheme';

export default function TabsLayout() {
  const c = usePalette();
  return (
    // On Call is shared: its roles show in Contacts as well as under More.
    <OnCallProvider>
      <NativeTabs tintColor={c.accent}>
        <NativeTabs.Trigger name="(feed)">
          <NativeTabs.Trigger.Icon sf={{ default: 'newspaper', selected: 'newspaper.fill' }} md="newspaper" />
          <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(signin)">
          <NativeTabs.Trigger.Icon sf={{ default: 'clock', selected: 'clock.fill' }} md="schedule" />
          <NativeTabs.Trigger.Label>Sign in</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(contacts)">
          <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="contacts" />
          <NativeTabs.Trigger.Label>Contacts</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(tasks)">
          <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist.checked' }} md="checklist" />
          <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(more)">
          <NativeTabs.Trigger.Icon sf="square.grid.3x3.fill" md="apps" />
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </OnCallProvider>
  );
}
