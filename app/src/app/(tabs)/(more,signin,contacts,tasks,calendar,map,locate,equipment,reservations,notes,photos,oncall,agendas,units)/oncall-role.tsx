import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { LinkedDocuments, useLinkedDocuments } from '@/linkeddocuments';
import { LinkedNotes, useLinkedNotes } from '@/linkednotes';
import { useOnCall } from '@/oncall/OnCallContext';
import { personName, type OnCallPerson, type OnCallRole } from '@/oncall/types';
import { addParty, partyKey, removeParty } from '@/parties/logic';
import { PartyAvatar } from '@/parties/PartyList';
import { PartyPicker } from '@/parties/PartyPicker';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

const MAX_NAME = 100;
const MAX_DESCRIPTION = 2000;

function Section({ title, children, c }: { title?: string; children: ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

function SmallButton({ label, onPress, c }: { label: string; onPress: () => void; c: Palette }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={6}>
      <Text style={{ color: c.accent, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function PersonLine({
  person,
  label,
  children,
  c,
}: {
  person: OnCallPerson;
  label: string;
  children: ReactNode;
  c: Palette;
}) {
  const name = personName(person);
  return (
    <View style={[styles.person, { borderColor: c.border }]}>
      <PartyAvatar party={person} c={c} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.personName, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.personLabel, { color: c.textMuted }]}>
          {person.kind === 'CONTACT' ? `${label} · Unit contact` : label}
        </Text>
      </View>
      {children}
    </View>
  );
}

// Create or edit an on-call role: its name, description and phone, who is in it and its
// linked notes.
export default function EditOnCallRole() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { api, location, changed } = useOnCall();
  const [existing, setExisting] = useState<OnCallRole | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState<'primary' | 'secondary' | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [primary, setPrimary] = useState<OnCallPerson | null>(null);
  const [secondaries, setSecondaries] = useState<OnCallPerson[]>([]);
  const linkedNotes = useLinkedNotes();
  const { reset: resetNotes } = linkedNotes;
  const linkedDocuments = useLinkedDocuments();
  const { reset: resetDocuments } = linkedDocuments;

  useEffect(() => {
    if (!id) return;
    api
      .role(id)
      .then((role) => {
        if (!role) throw new Error('This role has been deleted.');
        setExisting(role);
        setName(role.name);
        setDescription(role.description);
        setPhone(role.phone ?? '');
        setPrimary(role.primary);
        setSecondaries(role.secondaries);
        resetNotes(role.noteIds, role.notes);
        resetDocuments(role.documentIds, role.documents);
      })
      .catch((e) => {
        showError('Couldn’t open the role', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id, resetNotes, resetDocuments]);

  const canSave = name.trim().length > 0 && !saving && !loading;

  const save = async () => {
    if (!canSave || !location) return;
    setSaving(true);
    const input = {
      name: name.trim(),
      description,
      phone: phone.trim() || null,
      primary,
      secondaries,
      // Unchanged, an edit leaves the linked notes alone.
      ...(linkedNotes.changed ? { noteIds: linkedNotes.noteIds } : {}),
      ...(linkedDocuments.changed ? { documentIds: linkedDocuments.documentIds } : {}),
    };
    try {
      if (existing) await api.updateRole(existing.id, existing.version, input);
      else await api.createRole(location.id, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT the message says someone else saved first; the edits stay on
      // screen so they can be redone after refreshing.
      showError('Couldn’t save the role', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.name}”?`,
      'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteRole(existing.id);
          changed();
          // Past the role's own screen too, which has nothing left to show.
          router.dismissTo('/oncall');
        } catch (e) {
          showError('Couldn’t delete the role', e);
        }
      },
      true,
    );
  };

  const pick = (person: OnCallPerson) => {
    if (picking === 'primary') {
      setPrimary(person);
      setSecondaries((s) => removeParty(s, person));
    } else {
      setSecondaries((s) => addParty(s, person));
    }
  };

  // Taking out the primary moves the first of the others up, as a role with anyone in
  // it needs a primary.
  const removePrimary = () => {
    setPrimary(secondaries[0] ?? null);
    setSecondaries((s) => s.slice(1));
  };

  const makePrimary = (person: OnCallPerson) => {
    setSecondaries((s) => [...(primary ? [primary] : []), ...removeParty(s, person)]);
    setPrimary(person);
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit role' : 'New role',
        headerLeft: () => (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        ),
        headerRight: () => (
          <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" hitSlop={8}>
            {saving ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Text style={{ color: canSave ? c.accent : c.textMuted, fontSize: 17, fontWeight: '600' }}>Save</Text>
            )}
          </Pressable>
        ),
      }}
    />
  );

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}
      <Section c={c}>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
          placeholder="Role, e.g. Duty Officer"
          placeholderTextColor={c.textMuted}
          maxLength={MAX_NAME}
          autoFocus={!id}
          accessibilityLabel="Role name"
          style={[styles.nameInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What the role does (optional)"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>

      <Section title="PHONE" c={c}>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          placeholder="Optional, e.g. 0400 000 000"
          placeholderTextColor={c.textMuted}
          keyboardType="phone-pad"
          accessibilityLabel="Phone number"
          style={[styles.input, { color: c.text }]}
        />
        <Text style={[styles.hint, { color: c.textMuted }]}>
          A number that reaches whoever is on call, such as a duty phone that diverts to them.
        </Text>
      </Section>

      <Section title="ON CALL" c={c}>
        {primary ? (
          <PersonLine person={primary} label="Primary" c={c}>
            <SmallButton label="Change" onPress={() => setPicking('primary')} c={c} />
            <Pressable
              onPress={removePrimary}
              accessibilityRole="button"
              accessibilityLabel="Remove primary"
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={22} color={c.textMuted} />
            </Pressable>
          </PersonLine>
        ) : null}
        {secondaries.map((p) => (
          <PersonLine key={partyKey(p)} person={p} label="Secondary" c={c}>
            <SmallButton label="Make primary" onPress={() => makePrimary(p)} c={c} />
            <Pressable
              onPress={() => setSecondaries((s) => removeParty(s, p))}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${personName(p)}`}
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={22} color={c.textMuted} />
            </Pressable>
          </PersonLine>
        ))}
        <Pressable
          onPress={() => setPicking(primary ? 'secondary' : 'primary')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.add, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="person-add" size={18} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 16, fontWeight: '500' }}>
            {primary ? 'Add someone else' : 'Choose who is on call'}
          </Text>
        </Pressable>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          The primary is the first to contact. Add the unit’s members or contacts, or type a name for anyone else.
        </Text>
      </Section>

      <Section title="NOTES" c={c}>
        <LinkedNotes
          linked={linkedNotes}
          locationId={existing?.locationId ?? location?.id ?? null}
          title={name}
          documentCount={linkedDocuments.documentIds.length}
          c={c}
        />
      </Section>

      <Section title="DOCUMENTS (BETA)" c={c}>
        <LinkedDocuments
          linked={linkedDocuments}
          locationId={existing?.locationId ?? location?.id ?? null}
          noteCount={linkedNotes.noteIds.length}
          c={c}
        />
      </Section>

      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete role</Text>
        </Pressable>
      ) : null}

      <PartyPicker
        visible={picking !== null}
        title={picking === 'primary' ? 'Primary' : 'Add to role'}
        locationId={existing?.locationId ?? (id ? null : (location?.id ?? null))}
        exclude={[...(picking === 'secondary' && primary ? [primary] : []), ...secondaries]}
        onPick={pick}
        onClose={() => setPicking(null)}
      />
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  card: { borderRadius: 12, overflow: 'hidden' },
  nameInput: {
    fontSize: 17,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  descriptionInput: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 100,
    textAlignVertical: 'top',
  },
  input: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personName: { fontSize: 16, fontWeight: '500' },
  personLabel: { fontSize: 13 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
