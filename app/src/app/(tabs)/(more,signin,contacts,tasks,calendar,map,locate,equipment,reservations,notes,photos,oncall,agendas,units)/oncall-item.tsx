import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ContactActions } from '@/components/ContactActions';
import { LinkedDocumentsList } from '@/linkeddocuments';
import { LinkedNotesList } from '@/linkednotes';
import { PersonRow } from '@/oncall/components/RoleCard';
import { formatSince, useOnCall } from '@/oncall/OnCallContext';
import { personName, type OnCallPerson, type OnCallRole } from '@/oncall/types';
import { partyKey, removeParty } from '@/parties/logic';
import { PartyPicker } from '@/parties/PartyPicker';
import { memberContact, useRoleContacts } from '@/oncall/useRoleContacts';
import { confirm, showError } from '@/tasks/confirm';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

// One on-call role: what it does, its phone, who is in it and its linked notes, with controls to swap,
// add or take off people. Everything else is changed with Edit.
export default function OnCallItem() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version, changed } = useOnCall();
  const { online } = useOffline();
  const [role, setRole] = useState<OnCallRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Adding someone, or choosing who replaces `person`.
  const [picking, setPicking] = useState<{ replace: OnCallPerson | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const contacts = useRoleContacts(role ? [role] : null);

  const load = useCallback(
    () =>
      api.role(id).then(
        (found) => {
          if (found) {
            setRole(found);
            setError(null);
          } else {
            setError('This role has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the role'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Saves who is in the role, leaving its other fields as they are.
  const savePeople = async (primary: OnCallPerson | null, secondaries: OnCallPerson[], failure: string) => {
    if (!role) return;
    setSaving(true);
    try {
      const updated = await api.updateRole(role.id, role.version, {
        name: role.name,
        description: role.description,
        phone: role.phone,
        primary,
        secondaries,
      });
      setRole(updated);
      changed();
    } catch (e) {
      // On a CONFLICT someone else changed the role first; show what they saved.
      showError(failure, e);
      load();
    } finally {
      setSaving(false);
    }
  };

  // Adds `person`, as primary if nobody is, or puts them in the place of `replace`.
  const pick = (person: OnCallPerson) => {
    if (!role || !picking) return;
    const { replace } = picking;
    if (!replace) {
      if (role.primary) savePeople(role.primary, [...role.secondaries, person], 'Couldn’t add them');
      else savePeople(person, [], 'Couldn’t add them');
      return;
    }
    confirm(`Put ${personName(person)} on call?`, `${personName(replace)} will come off ${role.name}.`, 'Swap', () =>
      savePeople(
        role.primary && partyKey(role.primary) === partyKey(replace) ? person : role.primary,
        role.secondaries.map((p) => (partyKey(p) === partyKey(replace) ? person : p)),
        'Couldn’t swap them',
      ),
    );
  };

  // Taking off the primary moves the first of the others up, as a role with anyone in
  // it needs a primary.
  const remove = (person: OnCallPerson) => {
    if (!role) return;
    confirm(
      `Take ${personName(person)} off ${role.name}?`,
      undefined,
      'Take off',
      () =>
        role.primary && partyKey(role.primary) === partyKey(person)
          ? savePeople(role.secondaries[0] ?? null, role.secondaries.slice(1), 'Couldn’t take them off')
          : savePeople(role.primary, removeParty(role.secondaries, person), 'Couldn’t take them off'),
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: role?.name ?? 'Role',
        headerRight: () =>
          role && online ? (
            <Pressable
              onPress={() => router.push({ pathname: '/oncall-role', params: { id: role.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!role) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const people = [
    ...(role.primary ? [{ person: role.primary, label: 'Primary' }] : []),
    ...role.secondaries.map((person) => ({ person, label: 'Secondary' })),
  ];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <OfflineNotice />
      {role.description || role.phone ? (
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {role.description ? (
            <Text style={[styles.description, { color: c.text }]} selectable>
              {role.description}
            </Text>
          ) : null}
          {role.phone ? (
            <View
              style={[
                styles.phone,
                role.description ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border } : null,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.phoneLabel, { color: c.textMuted }]}>Phone</Text>
                <Text style={[styles.phoneValue, { color: c.text }]} selectable>
                  {role.phone}
                </Text>
              </View>
              <ContactActions name={role.name} mobile={role.phone} email={null} c={c} />
            </View>
          ) : null}
        </View>
      ) : null}
      {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
            {role.membersChangedAt ? `ON CALL · ${formatSince(role.membersChangedAt).toUpperCase()}` : 'ON CALL'}
          </Text>
          {saving ? <ActivityIndicator size="small" color={c.textMuted} /> : null}
        </View>
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {people.map(({ person, label }) => (
            <View key={partyKey(person)} style={[styles.row, { borderColor: c.border }]}>
              <PersonRow person={person} label={label} contact={memberContact(contacts, person)} c={c}>
                {online ? (
                  <>
                    <Pressable
                      onPress={() => setPicking({ replace: person })}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityLabel={`Swap ${personName(person)} for someone else`}
                      hitSlop={6}
                    >
                      <Text style={[styles.swap, { color: saving ? c.textMuted : c.accent }]}>Swap</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => remove(person)}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityLabel={`Take ${personName(person)} off the role`}
                      hitSlop={6}
                    >
                      <Ionicons name="close-circle" size={22} color={c.textMuted} />
                    </Pressable>
                  </>
                ) : null}
              </PersonRow>
            </View>
          ))}
          {online ? (
            <Pressable
              onPress={() => setPicking({ replace: null })}
              disabled={saving}
              accessibilityRole="button"
              style={({ pressed }) => [styles.add, { opacity: pressed || saving ? 0.6 : 1 }]}
            >
              <Ionicons name="person-add" size={18} color={c.accent} />
              <Text style={{ color: c.accent, fontSize: 16, fontWeight: '500' }}>
                {role.primary ? 'Add someone else' : 'Choose who is on call'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <LinkedNotesList noteIds={role.noteIds} notes={role.notes} locationId={role.locationId} c={c} />
      <LinkedDocumentsList
        documentIds={role.documentIds}
        documents={role.documents}
        locationId={role.locationId}
        c={c}
      />

      <HistoryLink entityType="on_call_role" id={role.id} title={role.name} c={c} />

      <PartyPicker
        visible={picking !== null}
        title={picking?.replace ? `Swap ${personName(picking.replace)}` : role.primary ? 'Add to role' : 'Primary'}
        locationId={role.locationId}
        exclude={people.map(({ person }) => person)}
        onPick={pick}
        onClose={() => setPicking(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  description: { fontSize: 16, lineHeight: 22, padding: 14 },
  phone: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  phoneLabel: { fontSize: 13 },
  phoneValue: { fontSize: 16, marginTop: 1 },
  section: { gap: 6 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '500' },
  row: { borderBottomWidth: StyleSheet.hairlineWidth },
  swap: { fontSize: 14, fontWeight: '600' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
});
