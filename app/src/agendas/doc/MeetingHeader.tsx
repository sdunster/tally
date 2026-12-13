import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionSheet, type SheetAction } from '@/components/ActionSheet';
import type { Palette } from '@/theme/colors';

import type { Meeting } from '../types';
import { Timer } from './Timer';

// `sf` is the icon in the native menu iOS shows in place of the sheet.
export type MenuAction = SheetAction & { sf: SFSymbol };

// The meeting's header: how long it has been going, and everything there is to do to the
// meeting itself under …. A finished meeting also has Edit, as it is read-only until then.
export function MeetingHeader({
  meeting,
  actions,
  editing,
  onEditing,
  c,
}: {
  meeting: Meeting;
  actions: MenuAction[];
  // Null when the meeting can be changed anyway.
  editing: boolean | null;
  onEditing: (editing: boolean) => void;
  c: Palette;
}) {
  const [menu, setMenu] = useState(false);
  const started = meeting.status === 'IN_PROGRESS' ? meeting.startedAt : null;
  const edit = editing === null ? null : editing ? 'Done' : 'Edit';

  if (Platform.OS === 'ios') {
    return (
      <>
        <Stack.Screen options={{ title: 'Meeting' }} />
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.View hidden={started === null}>
            <View>{started !== null ? <Timer startedAt={started} c={c} /> : null}</View>
          </Stack.Toolbar.View>
          <Stack.Toolbar.Button hidden={edit === null} onPress={() => onEditing(!editing)} tintColor={c.accent}>
            {edit ?? 'Edit'}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="Meeting options" tintColor={c.accent}>
            {actions.map((a) => (
              <Stack.Toolbar.MenuAction key={a.label} icon={a.sf} disabled={a.disabled} onPress={a.onPress}>
                {a.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        </Stack.Toolbar>
      </>
    );
  }
  return (
    <>
      <Stack.Screen
        options={{
          title: 'Meeting',
          headerRight: () => (
            <View style={styles.right}>
              {started !== null ? <Timer startedAt={started} c={c} /> : null}
              {edit ? (
                <Pressable onPress={() => onEditing(!editing)} accessibilityRole="button" hitSlop={8}>
                  <Text style={{ color: c.accent, fontSize: 17 }}>{edit}</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setMenu(true)}
                accessibilityRole="button"
                accessibilityLabel="Meeting options"
                hitSlop={8}
              >
                <Ionicons name="ellipsis-horizontal" size={24} color={c.accent} />
              </Pressable>
            </View>
          ),
        }}
      />
      <ActionSheet content={menu ? { title: meeting.title, actions } : null} onClose={() => setMenu(false)} c={c} />
    </>
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: 14, marginRight: 8 },
});
