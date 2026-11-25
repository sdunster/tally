import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePolling } from '@/agendas/usePolling';
import { useAuth } from '@/auth/AuthContext';
import { useChecklists } from '@/checklists/ChecklistsContext';
import { allChecked, byLine, progressLabel, uncheckedWarning, withItem } from '@/checklists/runs';
import type { ChecklistRun, ChecklistRunItem } from '@/checklists/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

// How often a run in progress is re-read, to show what others at the unit have checked.
const POLL_MS = 10_000;

function ItemRow({
  item,
  first,
  locked,
  onToggle,
  c,
}: {
  item: ChecklistRunItem;
  first: boolean;
  locked: boolean;
  onToggle: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onToggle}
      disabled={locked}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.checked, disabled: locked }}
      accessibilityLabel={item.text}
      style={({ pressed }) => [
        styles.item,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons
        name={item.checked ? 'checkmark-circle' : locked ? 'close-circle-outline' : 'ellipse-outline'}
        size={28}
        color={item.checked ? c.success : locked ? c.caution : c.textMuted}
      />
      <View style={styles.itemBody}>
        <Text style={[styles.itemText, { color: c.text }]}>{item.text}</Text>
        {item.checked && item.checkedAt !== null ? (
          <Text style={[styles.itemMeta, { color: c.textMuted }]}>{byLine(item.checkedBy, item.checkedAt)}</Text>
        ) : locked ? (
          <Text style={[styles.itemMeta, { color: c.caution }]}>Not checked</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

// One run of a checklist. In progress, anyone at the unit can check items off and finish
// it; finished, it is the result: what was checked, by whom and when.
export default function ChecklistRunScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, changed } = useChecklists();
  const { user } = useAuth();
  const [run, setRun] = useState<ChecklistRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [finishing, setFinishing] = useState(false);
  // Checks being saved. A poll that lands while one is on its way would show the item as
  // it was, so polls wait.
  const saving = useRef(0);

  const load = useCallback(
    () =>
      api.run(id).then(
        (found) => {
          if (saving.current > 0) return;
          setRun(found);
          setError(found ? null : 'This checklist run has been deleted.');
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the checklist'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const inProgress = run !== null && !run.finished;
  usePolling(inProgress, load, POLL_MS);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const toggle = async (item: ChecklistRunItem) => {
    if (!run || run.finished) return;
    const checked = !item.checked;
    // Shown at once; the server's answer, with anyone else's checks, replaces it.
    setRun((r) => r && withItem(r, item.index, checked, user?.name ?? null, Math.floor(Date.now() / 1000)));
    saving.current += 1;
    try {
      const saved = await api.setRunItem(run.id, item.index, checked);
      saving.current -= 1;
      if (saving.current === 0) setRun(saved);
      changed();
    } catch (e) {
      saving.current -= 1;
      // On a CONFLICT someone else finished it first; show what they saved.
      showError(checked ? 'Couldn’t check the item' : 'Couldn’t clear the item', e);
      load();
    }
  };

  const finish = () => {
    if (!run) return;
    const warning = uncheckedWarning(run);
    confirm(
      `Finish “${run.name}”?`,
      `${warning ? `${warning} ` : ''}Once it’s finished it can’t be changed.`,
      'Finish',
      async () => {
        setFinishing(true);
        try {
          setRun(await api.finishRun(run.id));
          changed();
        } catch (e) {
          showError('Couldn’t finish the checklist', e);
          load();
        } finally {
          setFinishing(false);
        }
      },
    );
  };

  const remove = () => {
    if (!run) return;
    confirm(
      run.finished ? 'Delete this result?' : 'Delete this run?',
      'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteRun(run.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t delete it', e);
        }
      },
      true,
    );
  };

  const screen = <Stack.Screen options={{ title: run?.name ?? 'Checklist', headerRight: () => null }} />;

  if (!run) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const complete = allChecked(run);
  const tone = run.finished ? (complete ? c.success : c.caution) : c.accent;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <View style={[styles.card, styles.summary, { backgroundColor: c.surface }]}>
        <View style={styles.summaryTop}>
          <Text style={[styles.progress, { color: c.text }]} accessibilityLiveRegion="polite">
            {progressLabel(run)}
          </Text>
          <Text style={[styles.state, { color: tone }]}>{run.finished ? 'Finished' : 'In progress'}</Text>
        </View>
        <View style={[styles.track, { backgroundColor: c.surfaceAlt }]}>
          <View
            style={[
              styles.bar,
              { backgroundColor: tone, width: `${run.itemCount ? (run.checkedCount / run.itemCount) * 100 : 0}%` },
            ]}
          />
        </View>
        <Text style={[styles.itemMeta, { color: c.textMuted }]}>Started {byLine(run.startedBy, run.startedAt)}</Text>
        {run.finished && run.finishedAt !== null ? (
          <Text style={[styles.itemMeta, { color: c.textMuted }]}>
            Finished {byLine(run.finishedBy, run.finishedAt)}
          </Text>
        ) : null}
      </View>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {run.items.map((item, i) => (
          <ItemRow
            key={item.index}
            item={item}
            first={i === 0}
            locked={run.finished || finishing}
            onToggle={() => toggle(item)}
            c={c}
          />
        ))}
      </View>

      {run.finished ? null : (
        <Pressable
          onPress={finish}
          disabled={finishing}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: c.accent, opacity: pressed || finishing ? 0.6 : 1 },
          ]}
        >
          {finishing ? (
            <ActivityIndicator color={c.accentText} />
          ) : (
            <Text style={[styles.buttonText, { color: c.accentText }]}>Finish</Text>
          )}
        </Pressable>
      )}
      <Pressable
        onPress={remove}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.buttonText, { color: c.danger }]}>{run.finished ? 'Delete result' : 'Delete run'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  summary: { padding: 14, gap: 8 },
  summaryTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  progress: { fontSize: 17, fontWeight: '600' },
  state: { fontSize: 13, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56,
  },
  itemBody: { flex: 1, gap: 2 },
  itemText: { fontSize: 16, lineHeight: 21 },
  itemMeta: { fontSize: 13 },
  button: { alignItems: 'center', justifyContent: 'center', padding: 14, borderRadius: 12, minHeight: 50 },
  buttonText: { fontSize: 16, fontWeight: '600' },
});
