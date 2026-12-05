import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { confirm, showError } from '@/tasks/confirm';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import type { DocumentFolder } from '@/documents/types';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function FolderRow({ folder, c, last }: { folder: DocumentFolder; c: Palette; last: boolean }) {
  const { api, changed } = useDocumentsContext();
  const [name, setName] = useState(folder.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === folder.name) {
      setName(folder.name);
      return;
    }
    try {
      await api.renameFolder(folder.id, trimmed);
      changed();
    } catch (e) {
      setName(folder.name);
      showError('Couldn’t rename the folder', e);
    }
  };

  const remove = () =>
    confirm(
      `Delete the “${folder.name}” folder?`,
      'What’s in it isn’t deleted: it stays under All documents for the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteFolder(folder.id);
          changed();
        } catch (e) {
          showError('Couldn’t delete the folder', e);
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
        accessibilityLabel={`Rename ${folder.name}`}
        style={[styles.input, { color: c.text }]}
      />
      <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Delete ${folder.name}`} hitSlop={8}>
        <Ionicons name="trash-outline" size={20} color={c.danger} />
      </Pressable>
    </View>
  );
}

// Add, rename and delete the selected unit's document folders.
export default function DocumentFolders() {
  const c = usePalette();
  const { api, location, folders, changed } = useDocumentsContext();
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);

  const add = async () => {
    if (!location || !name.trim() || adding) return;
    setAdding(true);
    try {
      await api.createFolder(location.id, name.trim());
      setName('');
      changed();
    } catch (e) {
      showError('Couldn’t add the folder', e);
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
      data={folders}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen options={{ title: location ? `${location.name} folders` : 'Folders' }} />
          <View style={[styles.row, styles.single, { backgroundColor: c.surface }]}>
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={add}
              placeholder="New folder, e.g. Vehicles"
              placeholderTextColor={c.textMuted}
              returnKeyType="done"
              maxLength={100}
              accessibilityLabel="New folder name"
              style={[styles.input, { color: c.text }]}
            />
            <Pressable
              onPress={add}
              disabled={!name.trim() || adding}
              accessibilityRole="button"
              accessibilityLabel="Add folder"
              hitSlop={8}
            >
              <Ionicons name="add-circle" size={26} color={name.trim() ? c.accent : c.textMuted} />
            </Pressable>
          </View>
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Folders group a unit’s documents, for example by vehicle or topic. Everything also shows under All
            documents.
          </Text>
        </View>
      }
      ListEmptyComponent={<Text style={[styles.hint, { color: c.textMuted }]}>No folders yet.</Text>}
      renderItem={({ item, index }) => <FolderRow folder={item} c={c} last={index === folders.length - 1} />}
      CellRendererComponent={({ children, index, style, ...props }) => (
        <View
          {...props}
          style={[
            style,
            index === 0 && styles.firstItem,
            index === folders.length - 1 && styles.lastItem,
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
