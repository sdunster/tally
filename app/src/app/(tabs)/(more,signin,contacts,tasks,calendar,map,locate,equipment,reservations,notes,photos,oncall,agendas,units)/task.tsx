import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { PhotoAttachments, useAttachedPhotos } from '@/attachments';
import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedNotes, useLinkedNotes } from '@/linkednotes';
import { PersonPicker } from '@/members/PersonPicker';
import { MAX_ASSIGNEES, memberName, sameIds } from '@/tasks/assignees';
import { DateField } from '@/tasks/components/DateField';
import { Segmented } from '@/tasks/components/Segmented';
import { confirm, showError } from '@/tasks/confirm';
import { addDays, todaySydney } from '@/tasks/dates';
import { useTasksContext } from '@/tasks/TasksContext';
import type { RecurrenceUnit, Task, TaskList, TaskMember } from '@/tasks/types';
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

function Row({ label, children, c, last }: { label: string; children: React.ReactNode; c: Palette; last?: boolean }) {
  return (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <Text style={[styles.rowLabel, { color: c.text }]}>{label}</Text>
      {children}
    </View>
  );
}

export default function EditTask() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, lists: unitLists, list: selectedList, changed } = useTasksContext();
  const { user } = useAuth();
  const [existing, setExisting] = useState<Task | null>(null);
  // A task opened from a notification can be at another unit than the one Tasks shows:
  // its lists are that unit's.
  const [otherUnitLists, setOtherUnitLists] = useState<TaskList[]>([]);
  const otherUnit = !!existing && !!location && existing.locationId !== location.id;
  const lists = otherUnit ? otherUnitLists : unitLists;
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [listId, setListId] = useState<string | null>(id ? null : (selectedList?.id ?? null));
  const [scheduled, setScheduled] = useState(false);
  const [dueDate, setDueDate] = useState(addDays(todaySydney(), 1));
  const [repeats, setRepeats] = useState(false);
  const [every, setEvery] = useState('1');
  const [unit, setUnit] = useState<RecurrenceUnit>('WEEKS');
  const [assignees, setAssignees] = useState<TaskMember[]>([]);
  const [picking, setPicking] = useState(false);
  // A task opened from a notification can be at another unit: its photos are that unit's.
  const photos = useAttachedPhotos(existing?.locationId ?? (id ? null : (location?.id ?? null)));
  const { reset: resetPhotos } = photos;
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;

  useEffect(() => {
    if (!id) return;
    api
      .task(id)
      .then((task) => {
        if (!task) throw new Error('This task has been deleted.');
        setExisting(task);
        setTitle(task.title);
        setDescription(task.description ?? '');
        setListId(task.list?.id ?? null);
        setScheduled(!!task.dueDate);
        if (task.dueDate) setDueDate(task.dueDate);
        setAssignees(task.assignees);
        resetPhotos(task.photos);
        resetNotes(task.noteIds, task.notes);
        setRepeats(!!task.recurrence);
        if (task.recurrence) {
          setEvery(String(task.recurrence.every));
          setUnit(task.recurrence.unit);
        }
      })
      .catch((e) => {
        showError('Couldn’t open the task', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id, resetPhotos, resetNotes]);

  useEffect(() => {
    if (!otherUnit || !existing) return;
    let cancelled = false;
    api
      .taskLists(existing.locationId)
      .catch(() => [])
      .then((l) => !cancelled && setOtherUnitLists(l));
    return () => {
      cancelled = true;
    };
  }, [api, otherUnit, existing]);

  const me: TaskMember | null = user?.id ? { id: user.id, firstName: user.name, lastName: '' } : null;
  const addAssignee = (m: TaskMember) =>
    setAssignees((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));
  const removeAssignee = (memberId: string) => setAssignees((prev) => prev.filter((p) => p.id !== memberId));
  // Unchanged, an edit leaves who it's assigned to alone, so members deleted since stay on it.
  const assigneesUnchanged =
    !!existing &&
    sameIds(
      assignees.map((m) => m.id),
      existing.assignees.map((m) => m.id),
    );
  const canAddAssignee = assignees.length < MAX_ASSIGNEES;

  const everyNumber = Number.parseInt(every, 10);
  const everyValid = !repeats || (everyNumber >= 1 && everyNumber <= 365);
  const canSave = title.trim().length > 0 && everyValid && !saving && !loading && !photos.blocking;

  const save = async () => {
    if (!canSave || !location) return;
    setSaving(true);
    const input = {
      title: title.trim(),
      description: description.trim() || null,
      listId,
      // A repeating task with no date is due today; the server fills that in.
      dueDate: scheduled ? dueDate : null,
      recurrence: repeats ? { every: everyNumber, unit } : null,
      ...(assigneesUnchanged ? {} : { assigneeIds: assignees.map((m) => m.id) }),
      // Unchanged, an edit leaves the photos alone.
      ...(photos.changed ? { photoAssetIds: photos.assetIds } : {}),
      // Likewise the linked notes.
      ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
    };
    try {
      if (existing) await api.updateTask(existing.id, existing.version, input);
      else await api.createTask(location.id, input);
      changed();
      router.back();
    } catch (e) {
      showError('Couldn’t save the task', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.title}”?`,
      'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteTask(existing.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t delete the task', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit task' : 'New task',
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
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>Save</Text>
            )}
          </Pressable>
        ),
      }}
    />
  );

  if (loading) {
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
          autoFocus={!id}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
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

      <Section title="PHOTOS" c={c}>
        <PhotoAttachments photos={photos} locationId={existing?.locationId ?? location?.id ?? null} c={c} />
      </Section>

      <Section title="NOTES" c={c}>
        <LinkedNotes
          linked={linkedNotes}
          locationId={existing?.locationId ?? location?.id ?? null}
          title={title}
          c={c}
        />
      </Section>

      <Section title="LIST" c={c}>
        <View style={styles.chips}>
          {[{ id: null as string | null, name: 'None' }, ...lists].map((l) => {
            const selected = l.id === listId;
            return (
              <Pressable
                key={l.id ?? 'none'}
                onPress={() => setListId(l.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.chip, { backgroundColor: selected ? c.accent : c.surfaceAlt }]}
              >
                <Text style={{ color: selected ? c.accentText : c.text, fontWeight: '500' }}>{l.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Every task shows under All tasks for {(otherUnit ? null : location?.name) ?? 'the unit'}. A list is an extra
          way to group them.
        </Text>
      </Section>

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
                {m.id === me?.id ? <Text style={{ color: c.textMuted }}> (you)</Text> : null}
              </Text>
              <Pressable
                onPress={() => removeAssignee(m.id)}
                accessibilityRole="button"
                accessibilityLabel={`Unassign ${name}`}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={22} color={c.textMuted} />
              </Pressable>
            </View>
          );
        })}
        {canAddAssignee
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
        <Text style={[styles.hint, styles.hintTop, { color: c.textMuted }]}>
          {assignees.length > 0
            ? 'Anyone at the unit can still see and complete it. Members you add are told it’s theirs.'
            : existing && existing.assigneeIds.length > 0 && assigneesUnchanged
              ? 'The members it was assigned to have since been deleted.'
              : 'Optional. Unassigned, it’s for anyone at the unit.'}
        </Text>
      </Section>

      <Section title="WHEN" c={c}>
        <Row label="Start on a date" c={c} last={!scheduled}>
          <Switch value={scheduled} onValueChange={setScheduled} trackColor={{ true: c.accent }} />
        </Row>
        {scheduled ? (
          <Row label="Date" c={c} last>
            <DateField value={dueDate} onChange={setDueDate} label="Date" />
          </Row>
        ) : null}
        <Text style={[styles.hint, { color: c.textMuted }]}>
          {scheduled
            ? 'The task stays under Scheduled until this day, then shows for everyone.'
            : repeats
              ? 'Due today.'
              : 'Shows for everyone straight away.'}
        </Text>
      </Section>

      <Section title="REPEAT" c={c}>
        <Row label="Repeats" c={c} last={!repeats}>
          <Switch value={repeats} onValueChange={setRepeats} trackColor={{ true: c.accent }} />
        </Row>
        {repeats ? (
          <>
            <Row label="Every" c={c}>
              <TextInput
                value={every}
                onChangeText={(t) => setEvery(t.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                maxLength={3}
                accessibilityLabel="Repeat every"
                style={[styles.everyInput, { color: c.text, backgroundColor: c.surfaceAlt }]}
              />
            </Row>
            <View style={styles.unitRow}>
              <Segmented
                options={[
                  { value: 'DAYS', label: everyNumber === 1 ? 'Day' : 'Days' },
                  { value: 'WEEKS', label: everyNumber === 1 ? 'Week' : 'Weeks' },
                ]}
                value={unit}
                onChange={setUnit}
              />
            </View>
          </>
        ) : null}
        <Text style={[styles.hint, { color: everyValid ? c.textMuted : c.danger }]}>
          {!everyValid
            ? 'Choose between 1 and 365.'
            : repeats
              ? `When someone completes it, it comes back ${everyNumber === 1 ? `a ${unit === 'DAYS' ? 'day' : 'week'}` : `${everyNumber} ${unit === 'DAYS' ? 'days' : 'weeks'}`} later.${unit === 'WEEKS' ? ' It isn’t overdue until it has shown for a full week.' : ''}`
              : 'Once completed, it’s done.'}
        </Text>
      </Section>

      <PersonPicker
        visible={picking}
        title="Assign to"
        locationId={existing?.locationId ?? (id ? null : (location?.id ?? null))}
        exclude={assignees.map((m) => m.id)}
        onPick={addAssignee}
        onClose={() => setPicking(false)}
      />

      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete task</Text>
        </Pressable>
      ) : null}
      {existing?.createdBy ? (
        <Text style={[styles.footer, { color: c.textMuted }]}>Added by {existing.createdBy}</Text>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  titleInput: { fontSize: 17, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  descriptionInput: {
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 88,
    textAlignVertical: 'top',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  hintTop: { paddingTop: 12 },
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
  everyInput: { fontSize: 16, minWidth: 56, textAlign: 'center', paddingVertical: 6, borderRadius: 8 },
  unitRow: { paddingHorizontal: 14, paddingVertical: 10 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
  footer: { textAlign: 'center', fontSize: 13 },
});
