import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { EMPTY_RUN, type HikeConfig, PRESET, readSetup, type TargetDraft, targetTimeText } from '@/hike/logic';
import { saveConfig, saveRun, useHike } from '@/hike/store';
import { confirm } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

const drafts = (config: HikeConfig): TargetDraft[] =>
  config.targets.map((t) => ({ distance: String(t.distance), time: targetTimeText(t.time) }));

// Hike tracker's lap length and targets, and clearing the hike.
export default function HikeSetup() {
  const c = usePalette();
  const { config, run } = useHike();
  const [lap, setLap] = useState(String(config.lap));
  const [rows, setRows] = useState<TargetDraft[]>(() => drafts(config));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const result = readSetup(lap, rows);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    saveConfig(result.config);
    router.back();
  };

  const update = (i: number, patch: Partial<TargetDraft>) => {
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
    setError(null);
  };

  const input = [styles.input, { color: c.text, backgroundColor: c.surface, borderColor: c.border }];

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable onPress={save} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Save</Text>
            </Pressable>
          ),
        }}
      />

      <Text style={[styles.label, { color: c.textMuted }]}>LAP LENGTH (METRES)</Text>
      <TextInput
        value={lap}
        onChangeText={(t) => {
          setLap(t);
          setError(null);
        }}
        keyboardType="decimal-pad"
        accessibilityLabel="Lap length in metres"
        style={input}
      />

      <Text style={[styles.label, { color: c.textMuted, marginTop: 12 }]}>TARGETS</Text>
      <Text style={[styles.note, { color: c.textMuted }]}>
        Distance in metres. Time in minutes (55) or hours and minutes (1:15), or leave it blank for a distance with no
        time.
      </Text>
      {rows.map((row, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.field}>
            <Text style={[styles.small, { color: c.textMuted }]}>Distance</Text>
            <TextInput
              value={row.distance}
              onChangeText={(t) => update(i, { distance: t })}
              keyboardType="decimal-pad"
              placeholder="4000"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`Target ${i + 1} distance in metres`}
              style={input}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.small, { color: c.textMuted }]}>Time</Text>
            <TextInput
              value={row.time}
              onChangeText={(t) => update(i, { time: t })}
              keyboardType="numbers-and-punctuation"
              placeholder="No time"
              placeholderTextColor={c.textMuted}
              accessibilityLabel={`Target ${i + 1} time, optional`}
              style={input}
            />
          </View>
          <Pressable
            onPress={() => setRows((r) => r.filter((_, j) => j !== i))}
            accessibilityRole="button"
            accessibilityLabel={`Remove target ${i + 1}`}
            hitSlop={6}
            style={styles.remove}
          >
            <Ionicons name="remove-circle" size={26} color={c.danger} />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => setRows((r) => [...r, { distance: '', time: '' }])}
        accessibilityRole="button"
        style={styles.add}
        hitSlop={8}
      >
        <Ionicons name="add-circle" size={24} color={c.accent} />
        <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Add a target</Text>
      </Pressable>

      {error ? <Text style={[styles.error, { color: c.danger }]}>{error}</Text> : null}

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={() => {
            setLap(String(PRESET.lap));
            setRows(drafts(PRESET));
            setError(null);
          }}
          accessibilityRole="button"
          style={styles.groupRow}
        >
          <Text style={{ color: c.accent, fontSize: 16 }}>Restore presets</Text>
          <Text style={[styles.small, { color: c.textMuted }]}>400 m laps; 2 km, 4 km in 55:00, 6 km in 1:15:00</Text>
        </Pressable>
        {run.start !== null ? (
          <Pressable
            onPress={() =>
              confirm(
                'Clear this hike?',
                'Its laps are deleted and the clock goes back to zero.',
                'Clear',
                () => {
                  saveRun(EMPTY_RUN);
                  router.back();
                },
                true,
              )
            }
            accessibilityRole="button"
            style={[styles.groupRow, { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]}
          >
            <Text style={{ color: c.danger, fontSize: 16 }}>Clear hike</Text>
          </Pressable>
        ) : null}
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: '600' },
  note: { fontSize: 14, marginBottom: 4 },
  small: { fontSize: 13 },
  input: { fontSize: 17, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, height: 44 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  field: { flex: 1, gap: 4 },
  remove: { height: 44, justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  error: { fontSize: 15, fontWeight: '600' },
  group: { borderRadius: 12, marginTop: 16 },
  groupRow: { padding: 14, gap: 2 },
});
