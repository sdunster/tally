import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAgendas } from '@/agendas/AgendasContext';
import { MeetingDocument } from '@/agendas/doc/MeetingDocument';
import { usePalette } from '@/theme/useTheme';

// One meeting (`?id=`), or the meeting one of its agenda items is in, shown at that item
// (`?itemId=`, from a notification).
export default function MeetingScreen() {
  const c = usePalette();
  const { id, itemId } = useLocalSearchParams<{ id?: string; itemId?: string }>();
  const { api } = useAgendas();
  const [found, setFound] = useState<{ itemId: string; meetingId: string | null; error: string | null } | null>(null);

  const find = useCallback(() => {
    if (id || !itemId) return;
    api.getItem(itemId).then(
      (item) =>
        setFound({
          itemId,
          meetingId: item?.meetingId ?? null,
          error: item ? null : 'This item has been deleted.',
        }),
      (e: unknown) =>
        setFound({ itemId, meetingId: null, error: e instanceof Error ? e.message : 'Couldn’t load the meeting' }),
    );
  }, [api, id, itemId]);
  useEffect(find, [find]);

  const result = found?.itemId === itemId ? found : null;
  const meetingId = id ?? result?.meetingId;
  if (meetingId) return <MeetingDocument key={meetingId} id={meetingId} focusItem={itemId} c={c} />;
  return (
    <View style={[styles.center, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ title: 'Meeting' }} />
      {result?.error ? (
        <>
          <Text style={[styles.message, { color: c.textMuted }]}>{result.error}</Text>
          <Pressable onPress={find} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator color={c.accent} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  message: { textAlign: 'center', fontSize: 15 },
});
