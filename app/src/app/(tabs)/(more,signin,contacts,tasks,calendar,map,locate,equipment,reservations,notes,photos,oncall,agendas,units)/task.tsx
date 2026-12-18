import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { PhotoAttachments, PhotoGallery, useAttachedPhotos } from '@/attachments';
import { useAuth } from '@/auth/AuthContext';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedDocuments, LinkedDocumentsList, useLinkedDocuments } from '@/linkeddocuments';
import { LinkedNotes, LinkedNotesList, useLinkedNotes } from '@/linkednotes';
import { addParty, memberParty, removeParty, sameParties } from '@/parties/logic';
import { PartyList } from '@/parties/PartyList';
import { PartyPicker } from '@/parties/PartyPicker';
import type { Party } from '@/parties/types';
import { MAX_ASSIGNEES } from '@/tasks/assignees';
import { DateField } from '@/tasks/components/DateField';
import { Segmented } from '@/tasks/components/Segmented';
import { confirm, showError } from '@/tasks/confirm';
import { addDays, dateToDay, formatDay, todaySydney } from '@/tasks/dates';
import { useTasksContext } from '@/tasks/TasksContext';
import type { RecurrenceUnit, Task, TaskList } from '@/tasks/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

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

// "Completed Mon 7 Dec by Sam Lee. It can’t be changed."
function completedText({ completedAt, completedBy }: Task): string {
  const when = completedAt != null ? ` ${formatDay(dateToDay(new Date(completedAt * 1000)))}` : '';
  return `Completed${when}${completedBy ? ` by ${completedBy}` : ''}. It can’t be changed.`;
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
  const [assignees, setAssignees] = useState<Party[]>([]);
  const [picking, setPicking] = useState(false);
  // A task opened from a notification can be at another unit: its photos are that unit's.
  const photos = useAttachedPhotos(existing?.locationId ?? (id ? null : (location?.id ?? null)));
  const { reset: resetPhotos } = photos;
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;
  const linkedDocuments = useLinkedDocuments();
  const { reset: resetDocuments } = linkedDocuments;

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
        resetDocuments(task.documentIds, task.documents);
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
  }, [api, id, resetPhotos, resetNotes, resetDocuments]);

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

  const me = user?.id ? memberParty(user.id, user.name) : null;
  const addAssignee = (p: Party) => setAssignees((prev) => addParty(prev, p));
  // Unchanged, an edit leaves who it's assigned to alone, so members deleted since stay on it.
  const assigneesUnchanged = !!existing && sameParties(assignees, existing.assignees);

  const everyNumber = Number.parseInt(every, 10);
  const everyValid = !repeats || (everyNumber >= 1 && everyNumber <= 365);
  // A completed task can't be changed, only deleted: the server refuses an edit to it.
  const completed = !!existing && !existing.open;
  const canSave = title.trim().length > 0 && everyValid && !saving && !loading && !photos.blocking && !completed;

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
      ...(assigneesUnchanged ? {} : { assignees }),
      // Unchanged, an edit leaves the photos alone.
      ...(photos.changed ? { photoAssetIds: photos.assetIds } : {}),
      // Likewise the linked notes.
      ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
      ...(linkedDocuments.changed ? { documentIds: linkedDocuments.documentIds } : {}),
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
        title: completed ? 'Completed task' : id ? 'Edit task' : 'New task',
        headerLeft: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>{completed ? 'Close' : 'Cancel'}</Text>
          </Pressable>
        ),
        headerRight: () =>
          completed ? null : (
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

  const deleteButton = existing ? (
    <Pressable
      onPress={remove}
      accessibilityRole="button"
      style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete task</Text>
    </Pressable>
  ) : null;
  const addedBy = existing?.createdBy ? (
    <Text style={[styles.footer, { color: c.textMuted }]}>Added by {existing.createdBy}</Text>
  ) : null;

  // A completed task (only Search opens one) can't be changed, so it's shown, not edited.
  if (completed && existing) {
    return (
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.container}
        contentInsetAdjustmentBehavior="automatic"
      >
        {screen}
        <Text style={[styles.completed, { color: c.textMuted }]}>{completedText(existing)}</Text>
        <Section c={c}>
          <View style={styles.readBody}>
            <Text style={[styles.readTitle, { color: c.text }]}>{existing.title}</Text>
            {existing.description ? (
              <Text style={[styles.readDescription, { color: c.text }]}>{existing.description}</Text>
            ) : null}
          </View>
        </Section>
        {existing.photos.length > 0 ? (
          <Section title="PHOTOS" c={c}>
            <PhotoGallery assets={existing.photos} c={c} inset />
          </Section>
        ) : null}
        <LinkedNotesList noteIds={existing.noteIds} notes={existing.notes} locationId={existing.locationId} c={c} />
        <LinkedDocumentsList
          documentIds={existing.documentIds}
          documents={existing.documents}
          locationId={existing.locationId}
          c={c}
        />
        {existing.list || existing.assignees.length > 0 ? (
          <Section c={c}>
            {existing.list ? (
              <Row label="List" c={c} last={existing.assignees.length === 0}>
                <Text style={[styles.readValue, { color: c.textMuted }]}>{existing.list.name}</Text>
              </Row>
            ) : null}
            {existing.assignees.length > 0 ? (
              <Row label="Assigned to" c={c} last>
                <Text style={[styles.readValue, { color: c.textMuted }]}>
                  {existing.assignees.map((p) => p.name).join(', ')}
                </Text>
              </Row>
            ) : null}
          </Section>
        ) : null}
        <HistoryLink entityType="task" inSheet id={existing.id} title={existing.title} c={c} />
        {deleteButton}
        {addedBy}
      </ScrollView>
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
          documentCount={linkedDocuments.documentIds.length}
          c={c}
        />
      </Section>

      <Section title="DOCUMENTS (BETA)" c={c}>
        <LinkedDocuments
          linked={linkedDocuments}
          locationId={existing?.locationId ?? location?.id ?? null}
          noteCount={linkedNotes.noteIds.length}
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
        <PartyList
          parties={assignees}
          myId={me?.id ?? null}
          addLabel="Assign someone"
          meLabel="Assign to me"
          removeLabel="Unassign"
          max={MAX_ASSIGNEES}
          onAdd={() => setPicking(true)}
          onAddMe={me ? () => addAssignee(me) : null}
          onRemove={(p) => setAssignees((prev) => removeParty(prev, p))}
          c={c}
        />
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

      <PartyPicker
        visible={picking}
        title="Assign to"
        locationId={existing?.locationId ?? (id ? null : (location?.id ?? null))}
        exclude={assignees}
        onPick={addAssignee}
        onClose={() => setPicking(false)}
      />

      {existing ? <HistoryLink entityType="task" inSheet id={existing.id} title={existing.title} c={c} /> : null}
      {deleteButton}
      {addedBy}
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
  completed: { fontSize: 15, textAlign: 'center', paddingHorizontal: 16 },
  hintTop: { paddingTop: 12 },
  readBody: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  readTitle: { fontSize: 17, fontWeight: '600' },
  readDescription: { fontSize: 15 },
  readValue: { fontSize: 16, flexShrink: 1, textAlign: 'right', marginLeft: 16 },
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
