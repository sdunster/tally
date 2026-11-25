import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { formatRelative, sourceStyle } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import type { AppNotification } from '@/notifications/types';
import { useOpenNotification } from '@/notifications/useOpenNotification';
import { usePush } from '@/push/PushContext';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function NotificationRow({
  item,
  now,
  onPress,
  c,
}: {
  item: AppNotification;
  now: number;
  onPress: () => void;
  c: Palette;
}) {
  const style = sourceStyle(item.source);
  const color = c[style.color];
  const time = formatRelative(item.createdAt, now);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}. ${time} ago`}
      style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: color + '22' }]}>
        <Ionicons name={style.icon} size={20} color={color} />
      </View>
      <View style={styles.body}>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {style.label} · {time}
          </Text>
          {item.read ? null : <View style={[styles.dot, { backgroundColor: c.accent }]} />}
        </View>
        <Text style={[styles.title, { color: c.text, fontWeight: item.read ? '500' : '700' }]}>{item.title}</Text>
        {item.body ? <Text style={[styles.text, { color: c.textMuted }]}>{item.body}</Text> : null}
      </View>
    </Pressable>
  );
}

// Offers to turn on push notifications, at the top of the list, until they are on. Asking
// here rather than at launch means the system prompt comes when the person can see what
// it's for. Once refused, only Settings can turn them on, so it goes there.
function PushPrompt({ c }: { c: Palette }) {
  const { supported, permission, enable } = usePush();
  if (!supported || permission === null || permission === 'granted') return null;
  const denied = permission === 'denied';
  return (
    <View style={[styles.prompt, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Ionicons name="notifications-outline" size={22} color={c.accent} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: c.text, fontWeight: '600' }]}>Get these on your phone</Text>
        <Text style={[styles.text, { color: c.textMuted }]}>
          {denied
            ? 'Notifications are off for Tally. Turn them on in Settings to hear about tasks, on-call changes and more as they happen.'
            : 'Turn on notifications to hear about tasks, on-call changes and more as they happen.'}
        </Text>
        <Pressable onPress={enable} accessibilityRole="button" hitSlop={8} style={styles.promptButton}>
          <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>
            {denied ? 'Open Settings' : 'Turn on notifications'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

// The user's notifications from the API, newest first. Opening the screen marks nothing
// read; tapping a row marks that one read and opens what it is about.
export default function Notifications() {
  const c = usePalette();
  const { notifications, unreadCount, hasMore, error, refreshing, loadingMore, refresh, loadMore, markAllRead } =
    useNotifications();
  const open = useOpenNotification();

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The "5m" labels tick over while the screen is open.
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(t);
  }, []);

  const header = (
    <Stack.Screen
      options={{
        headerRight: () => (
          <Pressable
            onPress={markAllRead}
            disabled={unreadCount === 0}
            accessibilityRole="button"
            accessibilityLabel="Mark all read"
            accessibilityState={{ disabled: unreadCount === 0 }}
            hitSlop={8}
          >
            <Text style={{ color: unreadCount === 0 ? c.textMuted : c.accent, fontSize: 17 }}>Mark all read</Text>
          </Pressable>
        ),
      }}
    />
  );

  if (notifications === null) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.danger }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={notifications}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />}
      onEndReached={hasMore ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <>
          {header}
          <PushPrompt c={c} />
          {error ? <Text style={[styles.errorBanner, { color: c.danger }]}>{error}</Text> : null}
        </>
      }
      ListEmptyComponent={<Text style={[styles.empty, { color: c.textMuted }]}>No notifications yet</Text>}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={c.accent} style={{ margin: 16 }} /> : undefined}
      renderItem={({ item }) => <NotificationRow item={item} now={now} onPress={() => open(item)} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  row: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12, flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { fontSize: 16 },
  text: { fontSize: 14, lineHeight: 19 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
  errorBanner: { textAlign: 'center', fontSize: 14, marginBottom: 8 },
  prompt: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    marginBottom: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  promptButton: { alignSelf: 'flex-start', marginTop: 4 },
});
