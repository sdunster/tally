import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { SESLOGIN_TARGETS } from '@/auth/seslogintarget';
import { Avatar } from '@/components/Avatar';
import { useContactsSync, type ContactsSyncStatus } from '@/contacts/ContactsContext';
import { openPrivacyPolicy } from '@/legal';
import { stopSharingForSignOut } from '@/locate/sharer';
import { badgeLabel } from '@/notifications/logic';
import { useNotifications } from '@/notifications/NotificationsContext';
import { Segmented } from '@/tasks/components/Segmented';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

function formatSyncedAt(at: number): string {
  return new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function lastSyncText({ lastSync }: ContactsSyncStatus): string {
  if (!lastSync) return '—';
  if (lastSync.full) return `Full download · ${lastSync.received.toLocaleString()}`;
  if (!lastSync.received) return 'No changes';
  return lastSync.received === 1 ? '1 change' : `${lastSync.received.toLocaleString()} changes`;
}

function syncButtonText({ syncing, progress }: ContactsSyncStatus): string {
  if (!syncing) return 'Update Now';
  const { received = 0, total } = progress ?? {};
  if (total) return `Updating… ${Math.min(received, total).toLocaleString()} of ${total.toLocaleString()}`;
  return 'Updating…';
}

function syncFootnote(s: ContactsSyncStatus): string {
  if (s.error) return `Couldn’t update: ${s.error}`;
  return 'Members and units are kept on this device so Contacts and Units work offline. They update automatically once a day when you open the app.';
}

// What the contacts and units sync has stored on the device.
function OfflineData() {
  const c = usePalette();
  const { status, syncNow, enabled } = useContactsSync();
  // Nothing is synced for an instance without the member directory.
  if (!enabled) return null;
  const rows: [string, string][] = [
    ['Members', status.count.toLocaleString()],
    ['Units', status.unitCount.toLocaleString()],
    ['Last updated', status.lastSyncedAt ? formatSyncedAt(status.lastSyncedAt) : 'Never'],
    ['Last update', lastSyncText(status)],
  ];

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>OFFLINE DATA</Text>
      <View style={[styles.group, { backgroundColor: c.surface }]}>
        {rows.map(([label, value]) => (
          <View key={label} style={[styles.row, styles.separated, { borderColor: c.border }]}>
            <Text style={[styles.rowLabel, { color: c.text }]}>{label}</Text>
            <Text style={[styles.rowValue, styles.statValue, { color: c.textMuted }]} numberOfLines={1}>
              {value}
            </Text>
          </View>
        ))}
        <Pressable
          onPress={() => void syncNow()}
          disabled={status.syncing}
          accessibilityRole="button"
          accessibilityState={{ disabled: status.syncing, busy: status.syncing }}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: status.syncing ? c.textMuted : c.accent }]}>
            {syncButtonText(status)}
          </Text>
        </Pressable>
      </View>
      <Text style={[styles.footnote, { color: status.error ? c.danger : c.textMuted }]}>{syncFootnote(status)}</Text>
    </View>
  );
}

export default function Profile() {
  const c = usePalette();
  const {
    user,
    logout,
    environment,
    devOptions,
    isSimulator,
    environmentPickerEnabled,
    setEnvironmentPickerEnabled,
    sesLoginTarget,
    setSesLoginTarget,
  } = useAuth();
  const { units, memberships, filterUnits } = useUnits();
  const shownUnits = filterUnits(units);
  const unread = badgeLabel(useNotifications().unreadCount);
  // My Details is the user's directory card, so it goes with the member directory.
  const { enabled: directoryEnabled } = useContactsSync();

  const showSesLoginTarget = devOptions;
  const sesLoginTargets = SESLOGIN_TARGETS.filter((t) => isSimulator || t.value !== 'LOCAL');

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

  // Turn on the sign-in screen's environment picker, then sign out so it can be used.
  const changeEnvironment = async () => {
    await setEnvironmentPickerEnabled(true);
    await signOut();
  };

  const confirmChangeEnvironment = () => {
    const message = 'You’ll be logged out, and the login screen will let you choose which environment to sign in to.';
    if (Platform.OS === 'web') {
      if (window.confirm(`Change environment?\n\n${message}`)) changeEnvironment();
      return;
    }
    Alert.alert('Change environment?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: changeEnvironment },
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

      {directoryEnabled ? (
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
      ) : null}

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

      {memberships ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>UNITS</Text>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {memberships.map((unit) => (
              <Pressable
                key={unit.id}
                onPress={() => router.push({ pathname: '/profile/unit-sop', params: { locationId: unit.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${unit.name}, ${unit.isAdmin ? 'Admin' : 'Member'}`}
                style={({ pressed }) => [
                  styles.row,
                  styles.separated,
                  { borderColor: c.border, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.rowLabel, styles.unitName, { color: c.text }]} numberOfLines={1}>
                  {unit.name}
                </Text>
                <View style={styles.rowEnd}>
                  <Text style={[styles.rowValue, { color: unit.isAdmin ? c.accent : c.textMuted }]}>
                    {unit.isAdmin ? 'Admin' : 'Member'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </View>
              </Pressable>
            ))}
            <Pressable
              onPress={() => router.push('/onboarding')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: c.accent }]}>Join or create a unit</Text>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          </View>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            Open a unit to change its settings. Join another unit, scan a join QR code, or set up a new one.
          </Text>
        </View>
      ) : null}

      {units && units.length > 1 ? (
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            <Pressable
              onPress={() => router.push('/profile/units')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.rowLabel, { color: c.text }]}>Units Shown</Text>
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
            The units Tasks, Notes, On Call, Equipment and the Map show.
          </Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          <Pressable
            onPress={() => router.push('/profile/passkeys')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              styles.separated,
              { borderColor: c.border, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.rowLabel, { color: c.text }]}>Passkeys</Text>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/profile/devices')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.rowLabel, { color: c.text }]}>Signed-in Devices</Text>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        </View>
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          The passkeys you sign in to Tally with, and the devices you’re signed in on.
        </Text>
      </View>

      <OfflineData />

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

      {devOptions || environmentPickerEnabled ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>DEVELOPER</Text>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {devOptions ? (
              <Pressable
                onPress={confirmChangeEnvironment}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.row,
                  (environmentPickerEnabled || showSesLoginTarget) && [styles.separated, { borderColor: c.border }],
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.rowLabel, { color: c.accent }]}>Change Environment</Text>
                <Text style={[styles.rowValue, { color: c.textMuted }]} numberOfLines={1}>
                  {environment.label}
                </Text>
              </Pressable>
            ) : null}
            {showSesLoginTarget ? (
              <View
                style={[styles.sesLogin, environmentPickerEnabled && [styles.separated, { borderColor: c.border }]]}
              >
                <View style={styles.sesLoginHeader}>
                  <Text style={[styles.rowLabel, { color: c.text }]}>SESLogin for Sign in</Text>
                  <Text style={[styles.rowValue, { color: c.textMuted }]} numberOfLines={1}>
                    {sesLoginTargets.find((t) => t.value === sesLoginTarget)?.label}
                  </Text>
                </View>
                <Segmented
                  options={sesLoginTargets.map((t) => ({
                    value: t.value,
                    label: t.value === 'LOCAL' ? 'Local' : t.label,
                  }))}
                  value={sesLoginTarget}
                  onChange={(target) => void setSesLoginTarget(target)}
                />
              </View>
            ) : null}
            {environmentPickerEnabled ? (
              <Pressable
                onPress={() => void setEnvironmentPickerEnabled(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={[styles.rowLabel, { color: c.accent }]}>Hide environment selector at login</Text>
              </Pressable>
            ) : null}
          </View>
          {showSesLoginTarget ? (
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              Which SESLogin site the Sign in tab uses.
              {isSimulator ? ' Local is a SESLogin API on localhost:8000.' : ''}
            </Text>
          ) : null}
          {environmentPickerEnabled && environment.id !== 'prod' ? (
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              The login screen keeps showing the selector while you’re on {environment.label}, so you can get back to
              Prod.
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={confirmLogout}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.danger }]}>Log out</Text>
        </Pressable>
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={() => router.push('/profile/delete-account')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.danger }]}>Delete Account</Text>
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      </View>

      <Text style={[styles.version, { color: c.textMuted }]}>
        Tally {Constants.expoConfig?.version ?? ''}
        {Application.nativeBuildVersion ? ` (${Application.nativeBuildVersion})` : ''}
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
  unitName: { flexShrink: 1 },
  sesLogin: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  sesLoginHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowValue: { fontSize: 16, flexShrink: 1 },
  statValue: { marginLeft: 16 },
  separated: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, marginLeft: 16 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16 },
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
