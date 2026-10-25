import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { confirm, showError } from '@/tasks/confirm';
import { useTasksContext } from '@/tasks/TasksContext';
import type { TaskList } from '@/tasks/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function ListRow({ list, c, last }: { list: TaskList; c: Palette; last: boolean }) {
  const { api, changed } = useTasksContext();
  const [name, setName] = useState(list.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === list.name) {
      setName(list.name);
      return;
    }
    try {
      await api.renameTaskList(list.id, trimmed);
      changed();
    } catch (e) {
      setName(list.name);
      showError('Couldn’t rename the list', e);
    }
  };

  const remove = () =>
    confirm(
      `Delete the “${list.name}” list?`,
      'Its tasks aren’t deleted: they stay under All tasks for the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteTaskList(list.id);
          changed();
        } catch (e) {
          showError('Couldn’t delete the list', e);
        }
      },
      true,
    );

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: c.surface },
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
      ]}
    >
      <TextInput
        value={name}
        onChangeText={setName}
        onSubmitEditing={rename}
        onBlur={rename}
        returnKeyType="done"
        maxLength={100}
        accessibilityLabel={`Rename ${list.name}`}
        style={[styles.input, { color: c.text }]}
      />
      <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Delete ${list.name}`} hitSlop={8}>
        <Ionicons name="trash-outline" size={20} color={c.danger} />
      </Pressable>
    </View>
  );
}

// Add, rename and delete the selected unit's task lists.
export default function TaskLists() {
  const c = usePalette();
  const { api, location, lists, changed } = useTasksContext();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);

  const add = async () => {
    if (!location || !name.trim() || adding) return;
    setAdding(true);
    try {
      await api.createTaskList(location.id, name.trim());
      setName('');
      changed();
    } catch (e) {
      showError('Couldn’t add the list', e);
    } finally {
      setAdding(false);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      data={lists}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen options={{ title: location ? `${location.name} lists` : 'Lists' }} />
          <View style={[styles.row, styles.single, { backgroundColor: c.surface }]}>
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={add}
              placeholder="New list, e.g. Vehicles"
              placeholderTextColor={c.textMuted}
              returnKeyType="done"
              maxLength={100}
              accessibilityLabel="New list name"
              style={[styles.input, { color: c.text }]}
            />
            <Pressable
              onPress={add}
              disabled={!name.trim() || adding}
              accessibilityRole="button"
              accessibilityLabel="Add list"
              hitSlop={8}
            >
              <Ionicons name="add-circle" size={26} color={name.trim() ? c.accent : c.textMuted} />
            </Pressable>
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Lists group a unit’s tasks, for example by vehicle or area. Every task also shows under All tasks.
          </Text>
        </View>
      }
      ListEmptyComponent={<Text style={[styles.hint, { color: c.textMuted }]}>No lists yet.</Text>}
      renderItem={({ item, index }) => <ListRow list={item} c={c} last={index === lists.length - 1} />}
      CellRendererComponent={({ children, index, style, ...props }) => (
        <View
          {...props}
          style={[
            style,
            index === 0 && styles.firstItem,
            index === lists.length - 1 && styles.lastItem,
            { overflow: 'hidden' },
          ]}
        >
          {children}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  header: { gap: 6, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 48 },
  single: { borderRadius: 12 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  hint: { fontSize: 13, marginHorizontal: 12 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
});
