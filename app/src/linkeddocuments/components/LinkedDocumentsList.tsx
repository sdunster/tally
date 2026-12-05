import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DocumentIcon } from '@/documents/components/DocumentIcon';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import type { Palette } from '@/theme/colors';

import type { LinkedDocument } from '../types';
import { useLinkedDocuments } from '../useLinkedDocuments';

// The read-only DOCUMENTS section of an item's detail screen: the documents it links, each
// opening the document. Links are changed in the item's Edit; the section isn't shown when
// there are none. A document deleted since is left out.
export function LinkedDocumentsList({
  documentIds,
  documents,
  locationId,
  c,
}: {
  documentIds: string[];
  documents: LinkedDocument[];
  locationId: string;
  c: Palette;
}) {
  const { api } = useDocumentsContext();
  const linked = useLinkedDocuments();
  const { reset, refresh } = linked;
  const hasLinks = documentIds.length > 0;

  useEffect(() => {
    reset(documentIds, documents);
  }, [reset, documentIds, documents]);

  // Back from reading or editing a note: show its latest title, or hide it if it was deleted.
  useFocusEffect(
    useCallback(() => {
      if (!hasLinks) return;
      let cancelled = false;
      api.documents(locationId, null).then(
        (list) => !cancelled && refresh(list),
        () => {
          // The titles shown stay as they were.
        },
      );
      return () => {
        cancelled = true;
      };
    }, [api, locationId, hasLinks, refresh]),
  );

  if (linked.documents.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: c.textMuted }]}>DOCUMENTS</Text>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        {linked.documents.map((note, i) => (
          <Pressable
            key={note.id}
            onPress={() => router.push({ pathname: '/document-item', params: { id: note.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${note.kind === 'PDF' ? 'PDF' : 'Note'}: ${note.title}`}
            accessibilityHint="Opens it"
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <DocumentIcon kind={note.kind} size={20} c={c} />
            <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
              {note.title}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  title: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  rowTitle: { flex: 1, fontSize: 16 },
});
