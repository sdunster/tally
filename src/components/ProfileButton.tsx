import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { HIDE_FEED } from '@/flags';
import { badgeLabel } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import { usePalette } from '@/theme/useTheme';
import { Avatar } from './Avatar';

export function ProfileButton() {
  const c = usePalette();
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  // Without the Feed's bell, Notifications open from Profile, so the unread count shows here.
  const badge = HIDE_FEED ? badgeLabel(unreadCount) : null;
  return (
    <Link href="/profile" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={badge ? `Profile and settings, ${badge} unread notifications` : 'Profile and settings'}
        hitSlop={8}
      >
        <Avatar name={user?.name ?? '?'} size={30} />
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
