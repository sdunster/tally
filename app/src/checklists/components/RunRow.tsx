import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import { allChecked, byLine, progressLabel } from '../runs';
import type { ChecklistRunSummary } from '../types';

// One run in a list: its checklist's name (unless the list is all one checklist's), how
// far through it is and who started or finished it. Tapping opens it.
export function RunRow({ run, showName = true, c }: { run: ChecklistRunSummary; showName?: boolean; c: Palette }) {
  const complete = allChecked(run);
  const who = run.finished
    ? `Finished ${byLine(run.finishedBy, run.finishedAt ?? run.startedAt)}`
    : `Started ${byLine(run.startedBy, run.startedAt)}`;
  const progress = progressLabel(run);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/checklist-run', params: { id: run.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${run.name}, ${progress}. ${who}`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons
        name={run.finished ? (complete ? 'checkmark-circle' : 'alert-circle') : 'ellipse-outline'}
        size={24}
        color={run.finished ? (complete ? c.success : c.caution) : c.accent}
      />
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {showName ? run.name : progress}
        </Text>
        {showName ? (
          <Text style={[styles.meta, { color: run.finished && !complete ? c.caution : c.textMuted }]}>{progress}</Text>
        ) : null}
        <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>
          {who}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 14, gap: 12 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
});
