import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { fixTaskDetails, fixTaskTitle, suggestList } from '@/equipment/fixTask';
import { statusColor } from '@/equipment/StatusBadge';
import { statusLabel, type EquipmentWithLog } from '@/equipment/types';
import { showError } from '@/tasks/confirm';
import { useTasksContext } from '@/tasks/TasksContext';
import type { TaskList } from '@/tasks/types';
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

// Shown straight after a piece of equipment is marked as having an issue or out of
// service: offers to add a task, at the equipment's unit, to get it fixed. The form
// starts filled in from the equipment and why its status changed; skipping adds nothing.
export default function EquipmentFixTask() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, locations } = useEquipmentContext();
  const { api: tasksApi, changed: tasksChanged } = useTasksContext();
  const [item, setItem] = useState<EquipmentWithLog | null>(null);
  const [lists, setLists] = useState<TaskList[]>([]);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [listId, setListId] = useState<string | null>(null);

  useEffect(() => {
    api
      .get(id)
      .then((found) => {
        // Nothing to fix if it's gone; there's no need to say so.
        if (!found) return router.back();
        setItem(found);
        setTitle(fixTaskTitle(found));
        setDescription(fixTaskDetails(found));
        // Lists are optional, so the form works without them.
        tasksApi
          .taskLists(found.locationId)
          .then((l) => {
            setLists(l);
            setListId(suggestList(l, found.type)?.id ?? null);
          })
          .catch(() => {});
      })
      .catch(() => router.back());
  }, [api, tasksApi, id]);

  const canSave = !!item && title.trim().length > 0 && !saving;
  const skip = () => router.back();

  const save = async () => {
    if (!canSave || !item) return;
    setSaving(true);
    try {
      await tasksApi.createTask(item.locationId, {
        title: title.trim(),
        description: description.trim() || null,
        listId,
        dueDate: null,
        recurrence: null,
      });
      tasksChanged();
      router.back();
    } catch (e) {
      showError('Couldn’t add the task', e);
      setSaving(false);
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: 'Add a task?',
        headerLeft: () => (
          <Pressable onPress={skip} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Skip</Text>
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

  const color = statusColor(item.status, c);
  const unit = locations?.find((l) => l.id === item.locationId)?.name ?? 'the unit';

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      {screen}
      <View style={[styles.card, styles.intro, { backgroundColor: c.surface, borderColor: color }]}>
        <Ionicons name="construct" size={22} color={color} />
        <Text style={[styles.introText, { color: c.text }]}>
          {item.name} is now <Text style={{ color, fontWeight: '600' }}>{statusLabel(item.status).toLowerCase()}</Text>.
          Add a task so someone at {unit} gets it fixed?
        </Text>
      </View>

      <Section c={c}>
        <TextInput
          value={title}
          onChangeText={(t) => setTitle(t.replace(/[\r\n]+/g, ' '))}
          placeholder="What needs doing?"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_TITLE}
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

      {lists.length > 0 ? (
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
        </Section>
      ) : null}

      <View style={styles.buttons}>
        <Pressable
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: c.accent, opacity: !canSave ? 0.5 : pressed ? 0.7 : 1 },
          ]}
        >
          {saving ? (
            <ActivityIndicator color={c.accentText} />
          ) : (
            <>
              <Ionicons name="add-circle" size={20} color={c.accentText} />
              <Text style={[styles.buttonText, { color: c.accentText }]}>Add task</Text>
            </>
          )}
        </Pressable>
        <Pressable
          onPress={skip}
          disabled={saving}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.buttonText, { color: c.text }]}>Skip, don’t add a task</Text>
        </Pressable>
      </View>
      <Text style={[styles.footer, { color: c.textMuted }]}>
        It shows under Tasks for everyone at {unit}. You can change it there later.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1.5 },
  introText: { flex: 1, fontSize: 16, lineHeight: 22 },
  titleInput: { fontSize: 17, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  descriptionInput: {
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 150,
    textAlignVertical: 'top',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  buttons: { gap: 10 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 50,
    borderRadius: 12,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  footer: { textAlign: 'center', fontSize: 13 },
});
