import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { DocumentIcon } from '@/documents/components/DocumentIcon';
import { useDocumentsContext } from '@/documents/DocumentsContext';
import type { Document } from '@/documents/types';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

const DAY = 86400;

// "Deleted 2 days ago · 28 days left": how long it can still be restored.
export function deletedLine(document: Document, now = Math.floor(Date.now() / 1000)): string {
  const ago = Math.floor((now - (document.deletedAt ?? now)) / DAY);
  const left = Math.max(0, Math.ceil(((document.purgeAt ?? now) - now) / DAY));
  const when = ago <= 0 ? 'Deleted today' : ago === 1 ? 'Deleted yesterday' : `Deleted ${ago} days ago`;
  return `${when}  ·  ${left === 1 ? '1 day' : `${left} days`} left`;
}

// The unit's deleted documents, which anyone at the unit can restore for 30 days. After
// that they go for good.
export default function DeletedDocuments() {
  const c = usePalette();
  const { api, location, changed, version } = useDocumentsContext();
  const [documents, setDocuments] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);

  const load = useCallback(
    () =>
      location
        ? api.deleted(location.id).then(
            (found) => {
              setDocuments(found);
              setError(null);
            },
            (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load Recently deleted'),
          )
        : Promise.resolve(),
    [api, location],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const restore = async (document: Document) => {
    setRestoring(document.id);
    try {
      await api.restore(document.id);
      changed();
      router.push({ pathname: '/document-item', params: { id: document.id } });
    } catch (e) {
      showError('Couldn’t restore it', e);
    } finally {
      setRestoring(null);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={documents ?? []}
      keyExtractor={(d) => d.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListHeaderComponent={
        <>
          <Stack.Screen options={{ title: 'Recently deleted' }} />
          <Text style={[styles.hint, { color: c.textMuted }]}>
            Deleted notes and PDFs stay here for 30 days, and anyone at {location?.name ?? 'the unit'} can restore them.
            Their space is freed as soon as they’re deleted.
          </Text>
        </>
      }
      ListEmptyComponent={
        documents === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ?? 'Nothing has been deleted in the last 30 days.'}
          </Text>
        )
      }
      renderItem={({ item }) => (
        <View style={[styles.row, { backgroundColor: c.surface }]}>
          <DocumentIcon kind={item.kind} c={c} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 13 }}>{deletedLine(item)}</Text>
          </View>
          <Pressable
            onPress={() => restore(item)}
            disabled={restoring !== null}
            accessibilityRole="button"
            accessibilityLabel={`Restore ${item.title}`}
            hitSlop={8}
          >
            {restoring === item.id ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Restore</Text>
            )}
          </Pressable>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8, paddingBottom: 48 },
  hint: { fontSize: 13, lineHeight: 18, marginBottom: 8, marginHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12 },
  title: { fontSize: 16, fontWeight: '500' },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32 },
});
