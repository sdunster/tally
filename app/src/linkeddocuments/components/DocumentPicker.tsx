import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DocumentIcon } from '@/documents/components/DocumentIcon';
import type { Document, DocumentsApi } from '@/documents/types';
import { matchingNotes } from '@/linkednotes/logic';
import type { Palette } from '@/theme/colors';

import type { LinkedDocument } from '../types';

// Choose documents from a unit's Documents, up to `max` of them. Ones already linked show
// ticked and can't be chosen again. Mount it to open it, so each opening starts afresh.
export function DocumentPicker({
  visible,
  api,
  locationId,
  max,
  linkedIds,
  onPick,
  onClose,
  c,
}: {
  visible: boolean;
  api: DocumentsApi;
  locationId: string;
  max: number;
  linkedIds: string[];
  onPick: (documents: LinkedDocument[]) => void;
  onClose: () => void;
  c: Palette;
}) {
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<LinkedDocument[]>([]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    // No folder: everything at the unit.
    api.documents(locationId, null).then(
      (list) => !cancelled && setNotes(list),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'Couldn’t load the unit’s documents.'),
    );
    return () => {
      cancelled = true;
    };
  }, [api, locationId, visible]);

  const toggle = (note: LinkedDocument) =>
    setChosen((prev) =>
      prev.some((n) => n.id === note.id)
        ? prev.filter((n) => n.id !== note.id)
        : prev.length < max
          ? [...prev, { id: note.id, title: note.title, kind: note.kind }]
          : prev,
    );

  const done = () => {
    onPick(chosen);
    onClose();
  };

  const shown = notes ? matchingNotes(notes, query) : [];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.background, paddingBottom: insets.bottom }]}>
        <View style={[styles.header, { borderColor: c.border, backgroundColor: c.surface }]}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: c.text }]}>Link documents</Text>
          <Pressable onPress={done} disabled={chosen.length === 0} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: chosen.length > 0 ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>
              {chosen.length > 0 ? `Link (${chosen.length})` : 'Link'}
            </Text>
          </Pressable>
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search documents"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search documents"
          style={[styles.search, { color: c.text, backgroundColor: c.surfaceAlt }]}
        />
        <Text style={[styles.hint, { color: c.textMuted }]}>
          {max > 0 ? `Choose up to ${max}. ` : ''}Linking doesn’t change a document.
        </Text>
        {error ? (
          <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
        ) : !notes ? (
          <ActivityIndicator color={c.accent} style={styles.loading} />
        ) : notes.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>This unit has no documents yet.</Text>
        ) : shown.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>Nothing matches “{query.trim()}”.</Text>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(n) => n.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const linked = linkedIds.includes(item.id);
              const picked = chosen.some((n) => n.id === item.id);
              const full = !picked && chosen.length >= max;
              return (
                <Pressable
                  onPress={() => toggle(item)}
                  disabled={linked || full}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: linked || picked, disabled: linked || full }}
                  accessibilityLabel={linked ? `${item.title}, already linked` : item.title}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      borderColor: c.border,
                      opacity: full ? 0.5 : 1,
                      backgroundColor: pressed ? c.surfaceAlt : c.surface,
                    },
                  ]}
                >
                  <DocumentIcon kind={item.kind} size={20} c={c} />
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
                  {linked ? <Text style={{ color: c.textMuted, fontSize: 13 }}>Linked</Text> : null}
                  <Ionicons
                    name={linked || picked ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={linked ? c.textMuted : picked ? c.accent : c.border}
                  />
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '600' },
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
