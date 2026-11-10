import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/apps/AppIcon';
import { enabledApps, findApp, tabApps } from '@/apps/registry';
import { HIDE_FEED } from '@/flags';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import type { Slot } from '@/tabs/slots';
import { confirm } from '@/tasks/confirm';
import { useTabBar } from '@/tabs/TabBarContext';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function FixedRow({ name, icon, c }: { name: string; icon: 'newspaper' | 'apps'; c: Palette }) {
  return (
    <View style={[styles.row, { backgroundColor: c.surface }]}>
      <AppIcon app={{ icon, color: c.textMuted }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, { color: c.text }]}>{name}</Text>
        <Text style={[styles.sub, { color: c.textMuted }]}>Always here</Text>
      </View>
      <Ionicons name="lock-closed" size={16} color={c.textMuted} />
    </View>
  );
}

// Choose the apps after Feed and before More. Each tab is either kept in place or filled
// automatically with an app you open often. Changing the tab bar rebuilds it, which would
// take you back to More, so changes are made to a draft and applied on the way out.
export default function TabBarSettings() {
  const c = usePalette();
  const { slots, setSlots, automaticSlots, defaultSlots, forgetUsage } = useTabBar();
  const { has } = useInstanceFeatures();
  const [draft, setDraftState] = useState<Slot[]>(slots);
  const [choosing, setChoosing] = useState<number | null>(null);
  const changed = useRef<Slot[] | null>(null);
  const reset = useRef(false);

  const setDraft = (next: Slot[]) => {
    changed.current = next;
    setDraftState(next);
  };

  useEffect(
    () => () => {
      // Usage goes first, so the slots are fitted without it.
      if (reset.current) forgetUsage();
      if (changed.current) setSlots(changed.current);
    },
    [setSlots, forgetUsage],
  );

  const resetToDefaults = () =>
    confirm(
      'Reset the tab bar?',
      'Your tabs go back to the ones a new user starts with, and Tally forgets which apps you open most.',
      'Reset',
      () => {
        reset.current = true;
        setDraft(defaultSlots());
        setChoosing(null);
      },
      true,
    );

  const move = (from: number, to: number) => {
    const next = [...draft];
    [next[from], next[to]] = [next[to], next[from]];
    setDraft(next);
  };

  const togglePin = (i: number) =>
    setDraft(draft.map((slot, j) => (j === i ? { ...slot, pinned: !slot.pinned } : slot)));

  // The chosen app is kept in place. If it was in another tab, the two swap.
  const choose = (i: number, app: string) => {
    const next = [...draft];
    const other = next.findIndex((slot) => slot.app === app);
    if (other >= 0 && other !== i) next[other] = { ...next[other], app: next[i].app };
    next[i] = { app, pinned: true };
    setDraft(next);
    setChoosing(null);
  };

  const allAuto = draft.every((slot) => !slot.pinned);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      <View style={styles.card}>
        {HIDE_FEED ? null : <FixedRow name="Feed" icon="newspaper" c={c} />}
        {draft.map((slot, i) => {
          const app = findApp(slot.app);
          if (!app) return null;
          const selected = choosing === i;
          return (
            <View
              key={slot.app}
              style={[
                styles.row,
                (!HIDE_FEED || i > 0) && styles.divider,
                { backgroundColor: selected ? c.surfaceAlt : c.surface, borderColor: c.border },
              ]}
            >
              <Pressable
                onPress={() => setChoosing(selected ? null : i)}
                accessibilityRole="button"
                accessibilityState={{ expanded: selected }}
                accessibilityLabel={`Tab ${i + 1}, ${app.name}, ${slot.pinned ? 'kept here' : 'automatic'}. Change app`}
                style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}
              >
                <AppIcon app={app} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                    {app.name}
                  </Text>
                  <Text style={[styles.sub, { color: c.textMuted }]}>{slot.pinned ? 'Kept here' : 'Automatic'}</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => togglePin(i)}
                accessibilityRole="switch"
                accessibilityState={{ checked: slot.pinned }}
                accessibilityLabel={`Keep ${app.name} here`}
                hitSlop={6}
                style={styles.control}
              >
                <Ionicons
                  name={slot.pinned ? 'pin' : 'pin-outline'}
                  size={20}
                  color={slot.pinned ? c.accent : c.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={() => move(i, i - 1)}
                disabled={i === 0}
                accessibilityRole="button"
                accessibilityLabel={`Move ${app.name} left`}
                hitSlop={6}
                style={[styles.control, { opacity: i === 0 ? 0.3 : 1 }]}
              >
                <Ionicons name="chevron-up" size={20} color={c.accent} />
              </Pressable>
              <Pressable
                onPress={() => move(i, i + 1)}
                disabled={i === draft.length - 1}
                accessibilityRole="button"
                accessibilityLabel={`Move ${app.name} right`}
                hitSlop={6}
                style={[styles.control, { opacity: i === draft.length - 1 ? 0.3 : 1 }]}
              >
                <Ionicons name="chevron-down" size={20} color={c.accent} />
              </Pressable>
            </View>
          );
        })}
        <View style={[styles.divider, { borderColor: c.border }]}>
          <FixedRow name="More" icon="apps" c={c} />
        </View>
      </View>

      {choosing !== null && draft[choosing] ? (
        <View>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>CHOOSE AN APP FOR TAB {choosing + 1}</Text>
          <View style={styles.card}>
            {enabledApps(tabApps, has).map((app, i) => {
              const current = app.id === draft[choosing].app;
              const elsewhere = !current && draft.some((slot) => slot.app === app.id);
              return (
                <Pressable
                  key={app.id}
                  onPress={() => choose(choosing, app.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: current }}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && styles.divider,
                    { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <AppIcon app={app} />
                  <Text style={[styles.name, { flex: 1, color: c.text }]}>{app.name}</Text>
                  {elsewhere ? <Text style={[styles.sub, { color: c.textMuted }]}>In tab bar</Text> : null}
                  {current ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <Text style={[styles.footnote, { color: c.textMuted }]}>
        Automatic tabs go to the apps you open most. They only change when you open Tally, never while you’re using it.
        Pin a tab to keep it where it is, or tap it to choose a different app.
      </Text>

      <Pressable
        onPress={() => {
          // After a reset, usage isn't forgotten until leaving, so don't go by it here.
          setDraft(reset.current ? defaultSlots() : automaticSlots());
          setChoosing(null);
        }}
        disabled={allAuto}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: c.surface, opacity: allAuto ? 0.4 : pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Make All Tabs Automatic</Text>
      </Pressable>

      <Pressable
        onPress={resetToDefaults}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Reset to Defaults</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  name: { fontSize: 16 },
  sub: { fontSize: 13, marginTop: 1 },
  control: { padding: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginHorizontal: 12, marginBottom: 6 },
  footnote: { fontSize: 13, lineHeight: 18, marginHorizontal: 12 },
  button: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
});
