import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { openPrivacyPolicy } from '@/legal';
import { stopSharingForSignOut } from '@/locate/sharer';
import { badgeLabel } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

export default function Profile() {
  const c = usePalette();
  const { user, logout, environment } = useAuth();
  const { units, filterUnits } = useUnits();
  const shownUnits = filterUnits(units);
  const unread = badgeLabel(useNotifications().unreadCount);

  // Notifications open in the More tab, among the screens they link to.
  const openNotifications = () => {
    router.back();
    router.navigate('/(tabs)/(more)/notifications');
  };

  // Stop any location share first, while there is still a token to stop it with.
  const signOut = async () => {
    await stopSharingForSignOut();
    await logout();
  };

  const confirmLogout = () => {
    if (Platform.OS === 'web') {
      signOut();
      return;
    }
    Alert.alert('Log out of Tally?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.header}>
        <Avatar name={user?.name ?? '?'} size={84} />
        <Text style={[styles.name, { color: c.text }]}>{user?.name}</Text>
        {user?.email ? <Text style={[styles.email, { color: c.textMuted }]}>{user.email}</Text> : null}
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={() => router.push('/profile/details')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>My Details</Text>
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={openNotifications}
          accessibilityRole="button"
          accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>Notifications</Text>
          <View style={styles.rowEnd}>
            {unread ? (
              <View style={[styles.badge, { backgroundColor: c.danger }]}>
                <Text style={styles.badgeText}>{unread}</Text>
              </View>
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </View>
        </Pressable>
      </View>

      {units && units.length > 1 ? (
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            <Pressable
              onPress={() => router.push('/profile/units')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: c.text }]}>Units</Text>
              <View style={styles.rowEnd}>
                <Text style={[styles.rowValue, { color: c.textMuted }]} numberOfLines={1}>
                  {!shownUnits || shownUnits.length === units.length
                    ? `All ${units.length}`
                    : shownUnits.length === 1
                      ? shownUnits[0].name
                      : `${shownUnits.length} of ${units.length}`}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </View>
            </Pressable>
          </View>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            The units Tasks, Notes, On Call, Equipment and the Unit Map show.
          </Text>
        </View>
      ) : null}

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={openPrivacyPolicy}
          accessibilityRole="link"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.text }]}>Privacy Policy</Text>
          <Ionicons name="open-outline" size={18} color={c.textMuted} />
        </Pressable>
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={confirmLogout}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.danger }]}>Log out</Text>
        </Pressable>
      </View>

      <Text style={[styles.version, { color: c.textMuted }]}>
        Tally {Constants.expoConfig?.version ?? ''}
        {environment.id === 'prod' ? '' : ` · ${new URL(environment.issuer).host}`}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20 },
  header: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  name: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  email: { fontSize: 15 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { fontSize: 16 },
  rowValue: { fontSize: 16, flexShrink: 1 },
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, marginLeft: 16 },
  section: { gap: 6 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  version: { textAlign: 'center', fontSize: 13 },
});
