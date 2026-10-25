import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { formatRelative, notificationRoute, sourceStyle } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import type { AppNotification } from '@/notifications/types';
import { useOnCall } from '@/oncall/OnCallContext';
import { useReservationsContext } from '@/reservations/ReservationsContext';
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

// The user's notifications from SESLogin, newest first. Opening the screen marks nothing
// read; tapping a row marks that one read and opens what it is about.
export default function Notifications() {
  const c = usePalette();
  const {
    notifications,
    unreadCount,
    hasMore,
    error,
    refreshing,
    loadingMore,
    refresh,
    loadMore,
    markRead,
    markAllRead,
  } = useNotifications();
  const selectEquipmentUnit = useEquipmentContext().select;
  const selectOnCallUnit = useOnCall().select;
  const selectReservationsUnit = useReservationsContext().select;

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The "5m" labels tick over while the screen is open.
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(t);
  }, []);

  const open = (n: AppNotification) => {
    if (!n.read) markRead([n.id]);
    const route = notificationRoute(n);
    if (!route) return;
    // The target screens read their record by id; selecting the unit too keeps the
    // app's own list on the same unit when you go back to it.
    if (n.locationId) {
      if (n.targetType === 'equipment') selectEquipmentUnit(n.locationId);
      else if (n.targetType === 'on_call_role') selectOnCallUnit(n.locationId);
      else if (n.targetType === 'reservation') selectReservationsUnit(n.locationId);
    }
    router.push(route);
  };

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
});
