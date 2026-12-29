import { Ionicons } from '@expo/vector-icons';
import { toPlainText } from '@tally/core/markdown';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { BetaBanner } from '@/documents/components/BetaBanner';
import { DocumentIcon } from '@/documents/components/DocumentIcon';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import { setDraft } from '@/documents/draft';
import { DocumentFileError, formatBytes, pickTextFile } from '@/documents/files';
import type { Document, DocumentUsage } from '@/documents/types';
import { useAddPdf } from '@/documents/useAddPdf';
import { useDocuments } from '@/documents/useDocuments';
import { formatEdited, titleMatches } from '@/notes/useNotes';
import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

// The first non-blank line of the text without its Markdown, under the title.
function preview(content: string): string | null {
  return (
    toPlainText(content)
      .split('\n')
      .find((line) => line.trim())
      ?.trim() ?? null
  );
}

function DocumentRow({ document, showFolder, c }: { document: Document; showFolder: boolean; c: Palette }) {
  const snippet = useMemo(() => preview(document.content), [document.content]);
  const meta = [
    formatEdited(document.updatedAt),
    document.file ? formatBytes(document.file.byteSize) : null,
    showFolder && document.folder ? document.folder.name : null,
  ].filter(Boolean);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/document-item', params: { id: document.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Open ${document.kind === 'PDF' ? 'PDF' : 'note'} ${document.title}`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <DocumentIcon kind={document.kind} c={c} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
          {document.title}
        </Text>
        {snippet ? (
          <Text style={[styles.snippet, { color: c.textMuted }]} numberOfLines={1}>
            {snippet}
          </Text>
        ) : null}
        <Text style={[styles.meta, { color: c.textMuted }]}>{meta.join('  ·  ')}</Text>
      </View>
    </Pressable>
  );
}

// Documents (beta): the selected unit's notes and PDFs together, newest change first, with
// buttons to write a note, add a PDF or import a text file as a note.
export default function Documents() {
  const c = usePalette();
  const { api, location, folder, locations, error: contextError, reload, changed, version } = useDocumentsContext();
  const { documents, error, refreshing, refresh } = useDocuments();
  const { online } = useOffline();
  const [search, setSearch] = useState('');
  const [usage, setUsage] = useState<DocumentUsage | null>(null);
  const addPdf = useAddPdf();
  const shown = documents?.filter((d) => titleMatches(d.title, search)) ?? [];

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    api.usage(location.id).then(
      (u) => !cancelled && setUsage(u),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [api, location, version]);

  const startPdf = useCallback(async () => {
    if (!location) return;
    const assetId = await addPdf.run(location.id);
    if (!assetId) return;
    try {
      const document = await api.createPdf(location.id, assetId, { folderId: folder?.id ?? null });
      changed();
      router.push({ pathname: '/document-item', params: { id: document.id } });
    } catch (e) {
      showError('Couldn’t add the PDF', e);
    }
  }, [addPdf, api, changed, folder, location]);

  const importText = useCallback(async () => {
    try {
      const imported = await pickTextFile();
      if (!imported) return;
      setDraft(imported);
      router.push({ pathname: '/document', params: { draft: '1' } });
    } catch (e) {
      if (e instanceof DocumentFileError) Alert.alert('Can’t import that file', e.message);
      else showError('Couldn’t read the file', e);
    }
  }, []);

  const header = <Stack.Screen options={{ title: 'Documents' }} />;

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t belong to any units yet.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const actions = [
    { key: 'note', icon: 'create-outline' as const, label: 'New note', onPress: () => router.push('/document') },
    { key: 'pdf', icon: 'document-attach-outline' as const, label: 'Add PDF', onPress: startPdf },
    { key: 'text', icon: 'download-outline' as const, label: 'Import text', onPress: importText },
  ];

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(d) => d.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <OfflineNotice />
          <BetaBanner c={c} />
          <Pressable
            onPress={() => router.push('/document-select')}
            accessibilityRole="button"
            accessibilityLabel={`Showing ${folder?.name ?? 'all documents'} at ${location.name}. Change`}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
                {location.name}
              </Text>
              <Text style={[styles.pickerSub, { color: c.textMuted }]} numberOfLines={1}>
                {folder ? folder.name : 'All documents'}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={c.textMuted} />
          </Pressable>
          {online ? (
            <View style={styles.actions}>
              {actions.map((a) => {
                const busy = a.key === 'pdf' && addPdf.busy;
                return (
                  <Pressable
                    key={a.key}
                    onPress={a.onPress}
                    disabled={addPdf.busy}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.action, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
                  >
                    {busy ? (
                      <ActivityIndicator color={c.accent} />
                    ) : (
                      <Ionicons name={a.icon} size={22} color={c.accent} />
                    )}
                    <Text style={[styles.actionText, { color: c.accent }]}>
                      {busy && addPdf.progress !== null ? `${Math.round(addPdf.progress * 100)}%` : a.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <View style={[styles.search, { backgroundColor: c.surface }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search titles"
              placeholderTextColor={c.textMuted}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search document titles"
              style={[styles.searchInput, { color: c.text }]}
            />
          </View>
        </View>
      }
      ListEmptyComponent={
        documents === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ??
              (search.trim()
                ? `Nothing with “${search.trim()}” in the title.`
                : folder
                  ? 'Nothing in this folder yet.'
                  : 'No documents yet. Write a note, or add a PDF.')}
          </Text>
        )
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {online ? (
            <Pressable
              onPress={() => router.push('/documents-deleted')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
            >
              <Ionicons name="trash-outline" size={18} color={c.textMuted} />
              <Text style={[styles.pickerTitle, { color: c.text, flex: 1, fontWeight: '400' }]}>Recently deleted</Text>
              <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
            </Pressable>
          ) : null}
          {usage ? (
            <Text style={[styles.usage, { color: c.textMuted }]}>
              {`PDFs use ${formatBytes(usage.bytes)} of ${formatBytes(usage.quotaBytes)} for ${location.name}.`}
            </Text>
          ) : null}
        </View>
      }
      renderItem={({ item }) => <DocumentRow document={item} showFolder={!folder} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8, paddingBottom: 48 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { fontSize: 16, fontWeight: '600' },
  pickerSub: { fontSize: 13 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 12 },
  actionText: { fontSize: 13, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderRadius: 12, padding: 12 },
  title: { fontSize: 16, fontWeight: '500' },
  snippet: { fontSize: 14 },
  meta: { fontSize: 13, marginTop: 2 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
  footer: { gap: 8, marginTop: 16 },
  usage: { fontSize: 13, textAlign: 'center' },
});
