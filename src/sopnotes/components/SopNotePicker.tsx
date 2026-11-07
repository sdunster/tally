import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { matchingNotes } from '@/linkednotes/logic';
import type { Note, NotesApi } from '@/notes/types';
import type { Palette } from '@/theme/colors';

import type { SopNote } from '../types';

// Choose the note that holds a unit's SOP for one place: one of the unit's notes, a new note,
// or no note. Tapping a note links it straight away. Mount it to open it, so each opening
// starts afresh.
export function SopNotePicker({
  api,
  locationId,
  label,
  current,
  busy,
  onChoose,
  onNew,
  onOpen,
  onRemove,
  onClose,
  c,
}: {
  api: NotesApi;
  locationId: string;
  // The place's name, e.g. "On Call".
  label: string;
  current: SopNote | null;
  // A change is being saved.
  busy: boolean;
  onChoose: (noteId: string) => void;
  onNew: () => void;
  onOpen: () => void;
  onRemove: () => void;
  onClose: () => void;
  c: Palette;
}) {
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    // No folder: every note at the unit.
    api.notes(locationId, null).then(
      (list) => !cancelled && setNotes(list),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'Couldn’t load the unit’s notes.'),
    );
    return () => {
      cancelled = true;
    };
  }, [api, locationId]);

  const shown = notes ? matchingNotes(notes, query) : [];

  const actions = [
    { key: 'new', icon: 'add-circle' as const, label: 'New Note', onPress: onNew, show: true },
    {
      key: 'open',
      icon: 'document-text-outline' as const,
      label: 'Open Linked Note',
      onPress: onOpen,
      show: !!current,
    },
    { key: 'remove', icon: 'close-circle' as const, label: 'Remove Link', onPress: onRemove, show: !!current },
  ].filter((a) => a.show);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.background, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.surface }]}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
            {label}
          </Text>
          {busy ? <ActivityIndicator size="small" color={c.accent} /> : <View style={styles.headerSpacer} />}
        </View>
        <View style={[styles.actions, { backgroundColor: c.surface }]}>
          {actions.map((a, i) => (
            <Pressable
              key={a.key}
              onPress={a.onPress}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              style={({ pressed }) => [
                styles.action,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                { opacity: pressed || busy ? 0.6 : 1 },
              ]}
            >
              <Ionicons name={a.icon} size={18} color={a.key === 'remove' ? c.danger : c.accent} />
              <Text style={{ color: a.key === 'remove' ? c.danger : c.accent, fontSize: 16 }}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search notes"
          style={[styles.search, { color: c.text, backgroundColor: c.surfaceAlt }]}
        />
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Choose the note that explains how your unit uses {label}. Linking doesn’t change a note.
        </Text>
        {error ? (
          <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
        ) : !notes ? (
          <ActivityIndicator color={c.accent} style={styles.loading} />
        ) : notes.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>This unit has no notes yet. Try New Note.</Text>
        ) : shown.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>No notes match “{query.trim()}”.</Text>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(n) => n.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const linked = item.id === current?.noteId;
              return (
                <Pressable
                  onPress={() => onChoose(item.id)}
                  disabled={busy || linked}
                  accessibilityRole="button"
                  accessibilityState={{ selected: linked, disabled: busy }}
                  accessibilityLabel={linked ? `${item.title}, linked` : item.title}
                  style={({ pressed }) => [
                    styles.row,
                    { borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface },
                  ]}
                >
                  <View style={styles.rowText}>
                    <Text style={{ color: c.text, fontSize: 16 }} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.folder ? (
                      <Text style={{ color: c.textMuted, fontSize: 13 }} numberOfLines={1}>
                        {item.folder.name}
                      </Text>
                    ) : null}
                  </View>
                  {linked ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSpacer: { width: 52 },
  title: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  actions: { marginHorizontal: 16, marginTop: 12, borderRadius: 12, overflow: 'hidden' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 13 },
  search: {
    fontSize: 16,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  hint: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 10 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 24 },
  loading: { marginVertical: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
});
