import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { badgeLabel } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import { usePalette } from '@/theme/useTheme';

// The Feed header's bell, with the unread count on it.
export function NotificationsButton() {
  const c = usePalette();
  const { unreadCount } = useNotifications();
  const badge = badgeLabel(unreadCount);
  return (
    <Link href="/(tabs)/(feed)/notifications" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={badge ? `Notifications, ${badge} unread` : 'Notifications'}
        hitSlop={8}
        style={styles.button}
      >
        <Ionicons name="notifications-outline" size={26} color={c.accent} />
        {badge ? (
          <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.background }]}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  button: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
