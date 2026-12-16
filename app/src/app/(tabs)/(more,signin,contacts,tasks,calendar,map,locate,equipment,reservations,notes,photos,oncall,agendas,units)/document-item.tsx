import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DetailRow, DetailSection } from '@/components/DetailSection';
import { DocumentIcon } from '@/documents/components/DocumentIcon';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import { formatBytes, openPdf } from '@/documents/files';
import type { Document } from '@/documents/types';
import { HistoryLink } from '@/history';
import { NoteContent } from '@/notes/NoteContent';
import { formatNoteTime } from '@/notes/useNotes';
import { showError } from '@/tasks/confirm';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

// One document. A note shows its text; a PDF shows its file, which Open shows full screen,
// and its description. Edit changes either.
export default function DocumentItem() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, locations, version } = useDocumentsContext();
  const { online, reads } = useOffline();
  const [document, setDocument] = useState<Document | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(
    () =>
      api.document(id).then(
        (found) => {
          if (found) {
            setDocument(found);
            setError(null);
          } else {
            setError('This document has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the document'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const open = async () => {
    if (!document || opening) return;
    setOpening(true);
    try {
      await openPdf(api, document, await reads.pdf(document));
    } catch (e) {
      showError('Couldn’t open the PDF', e);
    } finally {
      setOpening(false);
    }
  };

  const screen = (
    <Stack.Screen
      options={{
        title: document?.kind === 'PDF' ? 'PDF' : 'Note',
        headerRight: () =>
          document && online ? (
            <Pressable
              onPress={() => router.push({ pathname: '/document', params: { id: document.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!document) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const unit = locations?.find((l) => l.id === document.locationId)?.name;
  const by = (who: string | null) => (who ? ` by ${who}` : '');
  const edited = document.updatedAt > document.createdAt;
  const details = [
    { label: 'Folder', value: document.folder?.name ?? 'None', muted: !document.folder },
    ...(unit ? [{ label: 'Unit', value: unit, muted: false }] : []),
    { label: 'Added', value: `${formatNoteTime(document.createdAt)}${by(document.createdBy)}`, muted: false },
    ...(edited
      ? [
          {
            label: 'Last edited',
            value: `${formatNoteTime(document.updatedAt)}${by(document.updatedBy)}`,
            muted: false,
          },
        ]
      : []),
  ];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <OfflineNotice />
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.title, { color: c.text }]} selectable>
          {document.title}
        </Text>
        {document.file ? (
          <Pressable
            onPress={open}
            disabled={opening}
            accessibilityRole="button"
            accessibilityLabel={`Open ${document.file.fileName}`}
            style={({ pressed }) => [styles.file, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
          >
            <DocumentIcon kind="PDF" size={32} c={c} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.fileName, { color: c.text }]} numberOfLines={2}>
                {document.file.fileName}
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 13 }}>{formatBytes(document.file.byteSize)}</Text>
            </View>
            {opening ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <View style={styles.openButton}>
                <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Open</Text>
                <Ionicons name="expand" size={16} color={c.accent} />
              </View>
            )}
          </Pressable>
        ) : null}
        {document.content ? (
          <NoteContent content={document.content} />
        ) : document.kind === 'NOTE' ? (
          <Text style={{ color: c.textMuted }}>No text yet.</Text>
        ) : null}
      </View>
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      <DetailSection title="DETAILS" c={c}>
        {details.map((d, i) => (
          <DetailRow
            key={d.label}
            label={d.label}
            value={d.value}
            muted={d.muted}
            last={i === details.length - 1}
            c={c}
          />
        ))}
      </DetailSection>

      <HistoryLink entityType="document" id={document.id} title={document.title} c={c} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden', padding: 14, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10 },
  fileName: { fontSize: 16, fontWeight: '500' },
  openButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
