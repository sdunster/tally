import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { DocumentIcon } from '@/documents/components/DocumentIcon';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import { useAddPdf } from '@/documents/useAddPdf';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';

import { MAX_LINKS, remainingSlots } from '../logic';
import type { LinkedDocumentsState } from '../useLinkedDocuments';
import { DocumentPicker } from './DocumentPicker';

// The DOCUMENTS (beta) part of an edit form: the documents linked from the item (tap one to
// open it, × to unlink it), and buttons to link the unit's documents or add a PDF straight
// from Files. `noteCount` is how many notes the item links: the two share a limit of 10.
export function LinkedDocuments({
  linked,
  locationId,
  noteCount,
  c,
}: {
  linked: LinkedDocumentsState;
  locationId: string | null;
  noteCount: number;
  c: Palette;
}) {
  const { api, changed } = useDocumentsContext();
  const addPdf = useAddPdf();
  const [picking, setPicking] = useState(false);
  const { documents, documentIds, refresh } = linked;
  const hasLinks = documentIds.length > 0;
  const remaining = Math.max(0, MAX_LINKS - noteCount - documentIds.length);

  // Back from a document: show its latest title, or hide it if it was deleted.
  useFocusEffect(
    useCallback(() => {
      if (!locationId || !hasLinks) return;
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

  const unlink = (id: string, title: string) =>
    confirm(`Unlink “${title}”?`, 'It stays in Documents. It’s only taken off this item.', 'Unlink', () =>
      linked.remove(id),
    );

  // The PDF goes into Documents now; the link is saved with the item. If the form is then
  // discarded, the PDF stays in Documents, unlinked.
  const startPdf = async () => {
    if (!locationId || addPdf.busy) return;
    const assetId = await addPdf.run(locationId);
    if (!assetId) return;
    try {
      const document = await api.createPdf(locationId, assetId, {});
      linked.add([{ id: document.id, title: document.title, kind: document.kind }], remaining);
      changed();
    } catch (e) {
      showError('Couldn’t add the PDF', e);
    }
  };

  const canAdd = remaining > 0 && !!locationId;

  return (
    <>
      {documents.map((document, i) => (
        <View
          key={document.id}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
        >
          <Pressable
            onPress={() => router.push({ pathname: '/document-item', params: { id: document.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${document.kind === 'PDF' ? 'PDF' : 'Note'}: ${document.title}`}
            accessibilityHint="Opens it"
            style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}
          >
            <DocumentIcon kind={document.kind} size={20} c={c} />
            <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={1}>
              {document.title}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => unlink(document.id, document.title)}
            accessibilityRole="button"
            accessibilityLabel={`Unlink ${document.title}`}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={22} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
      {canAdd
        ? [
            { key: 'link', icon: 'link' as const, label: 'Link document', onPress: () => setPicking(true) },
            { key: 'pdf', icon: 'document-attach' as const, label: 'Add PDF', onPress: startPdf },
          ].map((action, i) => (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              disabled={addPdf.busy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.action,
                (documents.length > 0 || i > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              {action.key === 'pdf' && addPdf.busy ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Ionicons name={action.icon} size={16} color={c.accent} />
              )}
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>
                {action.key === 'pdf' && addPdf.progress !== null
                  ? `Uploading ${Math.round(addPdf.progress * 100)}%`
                  : action.label}
              </Text>
            </Pressable>
          ))
        : null}
      <Text style={[styles.hint, { color: c.textMuted }]}>
        {documents.length === 0
          ? 'Optional, in beta. Link the unit’s notes and PDFs from Documents, or add a PDF from your files.'
          : remaining === 0
            ? `Notes and documents together are at ${MAX_LINKS}, the most there can be.`
            : `Everyone at the unit can open them. Unlinking keeps them in Documents.`}
      </Text>
      {locationId && picking ? (
        <DocumentPicker
          visible
          api={api}
          locationId={locationId}
          max={remainingSlots([], noteCount + documentIds.length)}
          linkedIds={documentIds}
          onPick={(picked) => linked.add(picked, remaining)}
          onClose={() => setPicking(false)}
          c={c}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowTitle: { flex: 1, fontSize: 16 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingVertical: 12 },
});
