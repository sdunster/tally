import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccountApi } from '@/account/api';
import { useAuth } from '@/auth/AuthContext';
import { stopSharingForSignOut } from '@/locate/sharer';
import { confirm, showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

const GONE = [
  'Your sign-in, so this email can no longer sign in to your account',
  'Your name, in every unit you belong to',
  'Your unit memberships and any requests to join a unit',
  'Your passkeys, and every device you’re signed in on',
  'Any location you’re sharing',
];

// Deleting the account for good, as the App Store asks apps with sign-in to offer.
// Opened from Profile. The server does the work (`deleteMyAccount`); this explains
// what goes, asks once more, then signs out.
export default function DeleteAccount() {
  const c = usePalette();
  const api = useAccountApi();
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  const deleteAccount = async () => {
    setBusy(true);
    try {
      // While the token still works: stop any share and its background updates.
      await stopSharingForSignOut();
      await api.deleteAccount();
    } catch (e) {
      setBusy(false);
      showError('Couldn’t delete your account', e);
      return;
    }
    await logout();
  };

  const confirmDelete = () =>
    confirm('Delete your account?', 'This can’t be undone.', 'Delete Account', () => void deleteAccount(), true);

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.section}>
        <Text style={[styles.body, { color: c.text }]}>
          Deleting your account{user?.email ? ` (${user.email})` : ''} removes, straight away:
        </Text>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          {GONE.map((line, i) => (
            <View
              key={line}
              style={[
                styles.row,
                i < GONE.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <Text style={[styles.rowText, { color: c.text }]}>{line}</Text>
            </View>
          ))}
        </View>
      </View>

      <Text style={[styles.hint, { color: c.textMuted }]}>
        What you added to a unit — tasks, notes, photos, equipment logs and the like — belongs to the unit and stays
        there for its other members, shown as by a deleted member.
      </Text>
      <Text style={[styles.hint, { color: c.textMuted }]}>
        If you’re the only admin of a unit that has other members, make someone else an admin first.
      </Text>
      <Text style={[styles.hint, { color: c.textMuted }]}>
        You can sign up again later with the same email, but you’ll start afresh.
      </Text>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={confirmDelete}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
          style={({ pressed }) => [styles.row, styles.button, { opacity: pressed ? 0.6 : 1 }]}
        >
          {busy ? <ActivityIndicator color={c.danger} /> : null}
          <Text style={[styles.action, { color: busy ? c.textMuted : c.danger }]}>
            {busy ? 'Deleting…' : 'Delete Account'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  section: { gap: 10 },
  body: { fontSize: 16, marginHorizontal: 4 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { paddingHorizontal: 16, paddingVertical: 12 },
  rowText: { fontSize: 15 },
  button: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 14 },
  action: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, marginHorizontal: 12 },
});
