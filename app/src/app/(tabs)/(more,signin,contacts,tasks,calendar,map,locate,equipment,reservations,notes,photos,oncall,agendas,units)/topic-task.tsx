import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { MAX_LINKS } from '@/agendas/links';
import { itemTitle } from '@/agendas/logic';
import type { AgendaItem } from '@/agendas/types';
import { useTasksApi } from '@/agendas/useTasksApi';
import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { PersonPicker } from '@/members/PersonPicker';
import { MAX_ASSIGNEES, memberName } from '@/tasks/assignees';
import { DateField } from '@/tasks/components/DateField';
import { showError } from '@/tasks/confirm';
import { addDays, todaySydney } from '@/tasks/dates';
import { useTasksContext } from '@/tasks/TasksContext';
import type { TaskMember } from '@/tasks/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_TITLE = 200;

function Section({ title, children, c }: { title?: string; children: React.ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// A task made from a topic of a running meeting (`?itemId=`): created at the meeting's unit,
// whichever unit Tasks is showing, then linked to the topic. Titled after the topic to start.
export default function TopicTask() {
  const c = usePalette();
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  const { api, changed } = useAgendas();
  const tasks = useTasksApi();
  const { changed: tasksChanged } = useTasksContext();
  const { user } = useAuth();
  const [item, setItem] = useState<AgendaItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignees, setAssignees] = useState<TaskMember[]>([]);
  const [picking, setPicking] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [dueDate, setDueDate] = useState(addDays(todaySydney(), 7));

  useEffect(() => {
    api
      .getItem(itemId)
      .then((found) => {
        if (!found) throw new Error('This topic has been deleted.');
        setItem(found);
        setTitle(itemTitle(found, found.position));
      })
      .catch((e) => {
        showError('Couldn’t open the topic', e);
        router.back();
      });
  }, [api, itemId]);

  const me: TaskMember | null = user?.id ? { id: user.id, firstName: user.name, lastName: '' } : null;
  const addAssignee = (m: TaskMember) =>
    setAssignees((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
  const full = !!item && item.taskIds.length >= MAX_LINKS;
  const canSave = !!item && title.trim().length > 0 && !saving && !full;

  const save = async () => {
    if (!item || !canSave) return;
    setSaving(true);
    let task;
    try {
      task = await tasks.createTask(item.locationId, {
        title: title.trim(),
        description: description.trim() || null,
        listId: null,
        dueDate: scheduled ? dueDate : null,
        recurrence: null,
        assigneeIds: assignees.map((m) => m.id),
      });
    } catch (e) {
      showError('Couldn’t create the task', e);
      setSaving(false);
      return;
    }
    tasksChanged();
    try {
      // The topic may have changed while the form was open: link against what it is now.
      const latest = await api.getItem(item.id);
      if (!latest) throw new Error('The topic has been deleted.');
      await api.patchItem(latest.id, latest.version, { taskIds: [...latest.taskIds, task.id] });
    } catch (e) {
      showError(
        'The task was created, but not linked',
        new Error(`${e instanceof Error ? e.message : 'Something went wrong.'} Link it from the topic’s Link… button.`),
      );
    }
    changed();
    router.back();
  };

  const screen = (
    <Stack.Screen
      options={{
        title: 'New task',
        headerLeft: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" hitSlop={8}>
            {saving ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>Add</Text>
            )}
          </Pressable>
        ),
      }}
    />
  );

  if (!item) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}
      <Section c={c}>
        <TextInput
          value={title}
          onChangeText={(t) => setTitle(t.replace(/[\r\n]+/g, ' '))}
          placeholder="What needs doing?"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_TITLE}
          autoFocus
          accessibilityLabel="Title"
          style={[styles.titleInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Details (optional)"
          placeholderTextColor={c.textMuted}
          multiline
          accessibilityLabel="Details"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>
      <Text style={[styles.hint, { color: c.textMuted }]}>
        {full
          ? `This topic already links ${MAX_LINKS} tasks, the most it can.`
          : `The task is added to the unit’s tasks and linked to “${itemTitle(item, item.position)}”.`}
      </Text>

      <Section title="ASSIGNED TO" c={c}>
        {assignees.map((m, i) => {
          const name = memberName(m);
          return (
            <View
              key={m.id}
              style={[styles.memberRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
            >
              <Avatar name={name} size={32} />
              <Text style={[styles.memberName, { color: c.text }]} numberOfLines={1}>
                {name}
              </Text>
              <Pressable
                onPress={() => setAssignees((prev) => prev.filter((p) => p.id !== m.id))}
                accessibilityRole="button"
                accessibilityLabel={`Unassign ${name}`}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={22} color={c.textMuted} />
              </Pressable>
            </View>
          );
        })}
        {assignees.length < MAX_ASSIGNEES
          ? [
              { key: 'add', icon: 'person-add' as const, label: 'Assign a member', onPress: () => setPicking(true) },
              ...(me && !assignees.some((m) => m.id === me.id)
                ? [{ key: 'me', icon: 'person' as const, label: 'Assign to me', onPress: () => addAssignee(me) }]
                : []),
            ].map((row, i) => (
              <Pressable
                key={row.key}
                onPress={row.onPress}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.manage,
                  (assignees.length > 0 || i > 0) && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: c.border,
                  },
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Ionicons name={row.icon} size={16} color={c.accent} />
                <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>{row.label}</Text>
              </Pressable>
            ))
          : null}
      </Section>

      <Section title="WHEN" c={c}>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: c.text }]}>Due on a date</Text>
          <Switch value={scheduled} onValueChange={setScheduled} trackColor={{ true: c.accent }} />
        </View>
        {scheduled ? (
          <View style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
            <Text style={[styles.rowLabel, { color: c.text }]}>Date</Text>
            <DateField value={dueDate} onChange={setDueDate} label="Date" />
          </View>
        ) : null}
      </Section>

      <PersonPicker
        visible={picking}
        title="Assign to"
        locationId={item?.locationId ?? null}
        exclude={assignees.map((m) => m.id)}
        onPick={addAssignee}
        onClose={() => setPicking(false)}
      />
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  hint: { fontSize: 13, marginHorizontal: 12, marginTop: -12 },
  titleInput: { fontSize: 17, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  descriptionInput: {
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 88,
    textAlignVertical: 'top',
  },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  memberName: { flex: 1, fontSize: 16 },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
  },
  rowLabel: { fontSize: 16 },
});
