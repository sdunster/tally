import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { openAttachedPhotos } from '@/attachments';
import { useAuth } from '@/auth/AuthContext';
import { assetThumbSource } from '@/photos/images';
import { assigneeLabel } from '@/tasks/assignees';
import { confirm, showError } from '@/tasks/confirm';
import { addDays, formatDay, formatRecurrence, todaySydney } from '@/tasks/dates';
import { Segmented } from '@/tasks/components/Segmented';
import { useTasksContext } from '@/tasks/TasksContext';
import type { Task, TaskView } from '@/tasks/types';
import { useTasks } from '@/tasks/useTasks';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function nextDueDate(task: Task): string | null {
  if (!task.recurrence) return null;
  const days = task.recurrence.every * (task.recurrence.unit === 'WEEKS' ? 7 : 1);
  return addDays(todaySydney(), days);
}

// "Overdue · due Mon 3 Nov", "Due today", "Starts Fri 7 Nov" …
function whenLabel(task: Task, view: TaskView): { text: string; tone: 'danger' | 'muted' } | null {
  if (view === 'SCHEDULED') return { text: `Starts ${formatDay(task.showDate)}`, tone: 'muted' };
  if (task.overdue && task.dueDate) return { text: `Overdue · due ${formatDay(task.dueDate)}`, tone: 'danger' };
  if (!task.dueDate) return null;
  // A weekly task has until the day before it turns overdue: a full week of showing.
  const lastDay = task.overdueFrom ? addDays(task.overdueFrom, -1) : task.dueDate;
  if (lastDay !== task.dueDate) return { text: `Due by ${formatDay(lastDay)}`, tone: 'muted' };
  return { text: lastDay === todaySydney() ? 'Due today' : `Due ${formatDay(lastDay)}`, tone: 'muted' };
}

// A task's first photo, with how many it has; tapping opens them.
function PhotoThumb({ task, c }: { task: Task; c: Palette }) {
  const source = assetThumbSource(task.photos[0]);
  const count = task.photos.length;
  return (
    <Pressable
      onPress={() => openAttachedPhotos(task.photos, 0)}
      accessibilityRole="imagebutton"
      accessibilityLabel={count === 1 ? 'Photo' : `${count} photos`}
      style={({ pressed }) => [styles.thumb, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}
    >
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      {count > 1 ? (
        <View style={styles.thumbCount}>
          <Text style={styles.thumbCountText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function TaskRow({
  task,
  view,
  showList,
  myId,
  busy,
  onComplete,
  c,
}: {
  task: Task;
  view: TaskView;
  showList: boolean;
  myId: string | null;
  busy: boolean;
  onComplete: () => void;
  c: Palette;
}) {
  const when = whenLabel(task, view);
  const meta = [
    when,
    task.recurrence ? { text: formatRecurrence(task.recurrence), tone: 'muted' as const } : null,
    showList && task.list ? { text: task.list.name, tone: 'muted' as const } : null,
  ].filter((m): m is { text: string; tone: 'danger' | 'muted' } => m !== null);
  const assigned = assigneeLabel(task, myId);

  return (
    <View style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Pressable
        onPress={onComplete}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Complete ${task.title}`}
        hitSlop={10}
        style={({ pressed }) => [styles.check, { opacity: pressed || busy ? 0.5 : 1 }]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={c.accent} />
        ) : (
          <Ionicons name="ellipse-outline" size={28} color={task.overdue ? c.danger : c.textMuted} />
        )}
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.body, { opacity: pressed ? 0.6 : 1 }]}
        onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${task.title}`}
      >
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {task.title}
        </Text>
        {task.description ? (
          <Text style={[styles.description, { color: c.textMuted }]} numberOfLines={1}>
            {task.description}
          </Text>
        ) : null}
        {assigned ? (
          <View style={styles.assigned}>
            <Ionicons
              name={task.assignedToViewer ? 'person' : 'person-outline'}
              size={13}
              color={task.assignedToViewer ? c.accent : c.textMuted}
            />
            <Text
              style={[
                styles.metaText,
                { color: task.assignedToViewer ? c.accent : c.textMuted },
                task.assignedToViewer && styles.mine,
              ]}
              numberOfLines={1}
              accessibilityLabel={`Assigned to ${assigned}`}
            >
              {assigned}
            </Text>
          </View>
        ) : null}
        {meta.length > 0 ? (
          <View style={styles.meta}>
            {meta.map((m, i) => (
              <Text key={i} style={[styles.metaText, { color: m.tone === 'danger' ? c.danger : c.textMuted }]}>
                {i > 0 ? '·  ' : ''}
                {m.text}
              </Text>
            ))}
          </View>
        ) : null}
      </Pressable>
      {task.photos.length > 0 ? <PhotoThumb task={task} c={c} /> : null}
    </View>
  );
}

export default function Tasks() {
  const c = usePalette();
  const { api, location, list, locations, error: contextError, reload, changed } = useTasksContext();
  const { user } = useAuth();
  const [view, setView] = useState<TaskView>('DUE');
  const { tasks, error, refreshing, refresh } = useTasks(view);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const complete = (task: Task) => {
    const next = nextDueDate(task);
    confirm(
      `Complete “${task.title}”?`,
      next
        ? `It repeats, so it will come back ${formatDay(next)}.`
        : 'It will be marked done for everyone at the unit.',
      'Complete',
      async () => {
        setBusyId(task.id);
        try {
          const done = await api.completeTask(task.id, task.version);
          setNotice(done.open && done.dueDate ? `Done. Next due ${formatDay(done.dueDate)}.` : 'Done.');
          setTimeout(() => setNotice(null), 4000);
        } catch (e) {
          showError('Couldn’t complete the task', e);
        } finally {
          setBusyId(null);
          changed();
        }
      },
    );
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Tasks',
        headerRight: () =>
          location ? (
            <Pressable
              onPress={() => router.push('/task')}
              accessibilityRole="button"
              accessibilityLabel="New task"
              hitSlop={8}
            >
              <Ionicons name="add" size={28} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={tasks ?? []}
      keyExtractor={(t) => t.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <Pressable
            onPress={() => router.push('/task-select')}
            accessibilityRole="button"
            accessibilityLabel={`Showing ${list?.name ?? 'all tasks'} at ${location.name}. Change`}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
                {location.name}
              </Text>
              <Text style={[styles.pickerSub, { color: c.textMuted }]} numberOfLines={1}>
                {list ? list.name : 'All tasks'}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={c.textMuted} />
          </Pressable>
          <SopNoteBanner locationId={location.id} place="TASKS" />
          <Segmented
            options={[
              { value: 'DUE', label: 'Due' },
              { value: 'SCHEDULED', label: 'Scheduled' },
            ]}
            value={view}
            onChange={setView}
          />
          {notice ? (
            <View style={[styles.notice, { backgroundColor: c.surface }]} accessibilityLiveRegion="polite">
              <Ionicons name="checkmark-circle" size={18} color={c.success} />
              <Text style={{ color: c.text }}>{notice}</Text>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        tasks === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ??
              (view === 'DUE'
                ? 'Nothing due. Add a task with +, or see what’s coming up under Scheduled.'
                : 'Nothing scheduled. Give a task a future date and it will wait here until then.')}
          </Text>
        )
      }
      renderItem={({ item }) => (
        <TaskRow
          task={item}
          view={view}
          showList={!list}
          myId={user?.id ?? null}
          busy={busyId === item.id}
          onComplete={() => complete(item)}
          c={c}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { fontSize: 16, fontWeight: '600' },
  pickerSub: { fontSize: 13 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, padding: 12, gap: 10 },
  check: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  thumb: { width: 48, height: 48, borderRadius: 8, overflow: 'hidden' },
  thumbCount: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    minWidth: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
  },
  thumbCountText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  title: { fontSize: 16, fontWeight: '500' },
  description: { fontSize: 14 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  metaText: { fontSize: 13, marginRight: 4 },
  assigned: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  mine: { fontWeight: '600' },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
