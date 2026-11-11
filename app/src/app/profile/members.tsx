import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useRefreshWhileVisible } from '@/join/hooks';
import { looksLikeEmail, otherRole, requestsSummary, roleLabel, sortMembers } from '@/members/logic';
import { useMembersApi } from '@/members/hooks';
import type { MembersData, Role } from '@/members/types';
import { confirm, showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// A unit's admins manage its people here: answer requests to join, change roles, remove
// people, send and withdraw email invitations, and show a join QR code.
export default function Members() {
  const c = usePalette();
  const api = useMembersApi();
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const { units } = useUnits();
  const unitName = units?.find((u) => u.id === locationId)?.name;
  const [data, setData] = useState<MembersData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('MEMBER');

  const load = useCallback(async () => {
    try {
      setData(await api.load(locationId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load the members');
    }
  }, [api, locationId]);
  useRefreshWhileVisible(load);

  // Runs a change, then reloads; the API's message is shown if it refuses (the last admin
  // can't be removed, say).
  const change = async (title: string, action: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      showError(title, e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const manage = (personId: string, name: string, role: Role) => {
    const next = otherRole(role);
    const toggle = () => void change('Couldn’t change the role', () => api.setRole(locationId, personId, next));
    const remove = () =>
      confirm(
        `Remove ${name}?`,
        `They’ll lose access to ${unitName ?? 'the unit'} and its data.`,
        'Remove',
        () => void change('Couldn’t remove them', () => api.remove(locationId, personId)),
        true,
      );
    if (Platform.OS === 'web') {
      confirm(`Make ${name} ${next === 'ADMIN' ? 'an admin' : 'a member'}?`, undefined, 'Change', toggle);
      return;
    }
    Alert.alert(name, roleLabel(role), [
      { text: next === 'ADMIN' ? 'Make admin' : 'Make member', onPress: toggle },
      { text: 'Remove from unit', style: 'destructive', onPress: remove },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const sendInvite = async () => {
    if (await change('Couldn’t send the invitation', () => api.invite(locationId, email.trim(), inviteRole))) {
      setEmail('');
    }
  };

  if (!data) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <Stack.Screen options={{ title: 'Members' }} />
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={() => void load()} accessibilityRole="button" hitSlop={8}>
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
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'Members' }} />
      {error ? <Text style={{ color: c.danger, fontSize: 14 }}>{error}</Text> : null}

      <View style={styles.section}>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          <Pressable
            onPress={() => router.push({ pathname: '/profile/join-code', params: { locationId } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="qr-code" size={18} color={c.accent} />
            <Text style={[styles.rowLabel, { color: c.text }]}>Show join QR code</Text>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        </View>
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          Anyone who scans it with Tally joins {unitName ?? 'the unit'} straight away, so only show it to people you
          want in.
        </Text>
      </View>

      {data.requests.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>JOIN REQUESTS</Text>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {data.requests.map((r, i) => (
              <View
                key={r.personId}
                style={[
                  styles.requestRow,
                  i < data.requests.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderColor: c.border,
                  },
                ]}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: c.text }]}>{r.name}</Text>
                  <Text style={[styles.rowSub, { color: c.textMuted }]} numberOfLines={1}>
                    {r.email}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void change('Couldn’t decline', () => api.decline(locationId, r.personId))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Decline ${r.name}`}
                  hitSlop={8}
                >
                  <Text style={{ color: c.danger, fontSize: 16 }}>Decline</Text>
                </Pressable>
                <Pressable
                  onPress={() => void change('Couldn’t approve', () => api.approve(locationId, r.personId))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Approve ${r.name}`}
                  hitSlop={8}
                >
                  <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Approve</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            {requestsSummary(data.requests.length)} to join. Approving adds them as a member.
          </Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>MEMBERS</Text>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          {sortMembers(data.members).map((m, i, all) => (
            <Pressable
              key={m.personId}
              onPress={() => manage(m.personId, m.name, m.role)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${m.name}, ${roleLabel(m.role)}. Manage`}
              style={({ pressed }) => [
                styles.row,
                i < all.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.rowLabel, styles.rowText, { color: c.text }]} numberOfLines={1}>
                {m.name}
              </Text>
              <Text style={[styles.rowSub, { color: m.role === 'ADMIN' ? c.accent : c.textMuted }]}>
                {roleLabel(m.role)}
              </Text>
              <Ionicons name="ellipsis-horizontal" size={18} color={c.textMuted} />
            </Pressable>
          ))}
        </View>
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          Tap someone to change their role or remove them. A unit always keeps at least one admin.
        </Text>
      </View>

      {data.invites.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>PENDING INVITATIONS</Text>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {data.invites.map((invite, i) => (
              <View
                key={invite.id}
                style={[
                  styles.row,
                  i < data.invites.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.rowLabel, { color: c.text }]} numberOfLines={1}>
                    {invite.email}
                  </Text>
                  <Text style={[styles.rowSub, { color: c.textMuted }]}>{roleLabel(invite.role)}</Text>
                </View>
                <Pressable
                  onPress={() =>
                    confirm(
                      'Revoke invitation?',
                      `${invite.email} won’t be able to use the link they were sent.`,
                      'Revoke',
                      () => void change('Couldn’t revoke the invitation', () => api.revokeInvite(invite.id)),
                      true,
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Revoke invitation to ${invite.email}`}
                  hitSlop={8}
                >
                  <Text style={{ color: c.danger, fontSize: 16 }}>Revoke</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>INVITE BY EMAIL</Text>
        <View style={[styles.group, { backgroundColor: c.surface }]}>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={c.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            accessibilityLabel="Email address to invite"
            style={[styles.input, { color: c.text, borderColor: c.border }]}
          />
          <View style={[styles.segments, { backgroundColor: c.surfaceAlt }]} accessibilityRole="radiogroup">
            {(['MEMBER', 'ADMIN'] as Role[]).map((role) => {
              const selected = role === inviteRole;
              return (
                <Pressable
                  key={role}
                  onPress={() => setInviteRole(role)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[styles.segment, selected && { backgroundColor: c.accent }]}
                >
                  <Text style={{ color: selected ? c.accentText : c.text, fontWeight: '600' }}>{roleLabel(role)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={() => void sendInvite()}
            disabled={busy || !looksLikeEmail(email)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { opacity: pressed || busy || !looksLikeEmail(email) ? 0.5 : 1 }]}
          >
            <Text style={[styles.rowLabel, { color: c.accent, fontWeight: '600' }]}>Invite by email</Text>
          </Pressable>
        </View>
        <Text style={[styles.footnote, { color: c.textMuted }]}>
          They’re emailed a link that lasts 14 days. Inviting the same address again replaces the earlier link.
        </Text>
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, gap: 20, paddingBottom: 48 },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12 },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { fontSize: 16 },
  rowSub: { fontSize: 14 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  empty: { textAlign: 'center', fontSize: 15 },
  input: { fontSize: 16, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  segments: { flexDirection: 'row', borderRadius: 10, padding: 3, margin: 12 },
  segment: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
