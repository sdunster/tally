import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useOnCall } from '@/oncall/OnCallContext';
import { useSharedContacts } from '@/sharedcontacts/SharedContactsContext';
import type { SharedContact } from '@/sharedcontacts/types';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';

const MAX_NAME = 100;
const MAX_DESCRIPTION = 2000;
const MAX_EMAIL = 254;

function Section({ title, children, c }: { title?: string; children: ReactNode; c: Palette }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.surface }]}>{children}</View>
    </View>
  );
}

// Add or edit a contact added by hand: the selected unit's (`scope: 'unit'`, the
// default) or a statewide one (`scope: 'state'`, super users only). Editing (`id`) keeps
// the contact where it is.
export default function EditSharedContact() {
  const c = usePalette();
  const { id, scope } = useLocalSearchParams<{ id?: string; scope?: 'unit' | 'state' }>();
  const { location } = useOnCall();
  const { api, changed } = useSharedContacts();
  const [existing, setExisting] = useState<SharedContact | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneCanSms, setPhoneCanSms] = useState(false);
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!id) return;
    api
      .contact(id)
      .then((contact) => {
        if (!contact) throw new Error('This contact has been deleted.');
        setExisting(contact);
        setName(contact.name);
        setDescription(contact.description);
        setPhone(contact.phone ?? '');
        setPhoneCanSms(contact.phoneCanSms);
        setEmail(contact.email ?? '');
      })
      .catch((e) => {
        showError('Couldn’t open the contact', e);
        router.back();
      })
      .finally(() => setLoading(false));
  }, [api, id]);

  const statewide = existing ? existing.statewide : scope === 'state';
  const hasPhone = phone.trim().length > 0;
  const canSave = name.trim().length > 0 && !saving && !loading && (statewide || !!location || !!existing);

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    const input = {
      name: name.trim(),
      description,
      phone: phone.trim() || null,
      phoneCanSms: hasPhone && phoneCanSms,
      email: email.trim() || null,
    };
    try {
      if (existing) await api.updateContact(existing.id, existing.version, input);
      else await api.createContact(statewide ? null : location!.id, input);
      changed();
      router.back();
    } catch (e) {
      // On a CONFLICT the message says someone else saved first; the edits stay on
      // screen so they can be redone after refreshing.
      showError('Couldn’t save the contact', e);
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    confirm(
      `Delete “${existing.name}”?`,
      existing.statewide ? 'It will be removed for every member.' : 'It will be removed for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteContact(existing.id);
          changed();
          router.back();
        } catch (e) {
          showError('Couldn’t delete the contact', e);
        }
      },
      true,
    );
  };

  const screen = (
    <Stack.Screen
      options={{
        title: id ? 'Edit contact' : statewide ? 'New statewide contact' : 'New contact',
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

  const audience = statewide
    ? 'Every member sees statewide contacts in Contacts.'
    : `Everyone at ${location?.name ?? 'the unit'} sees this in Contacts.`;

  return (
    <KeyboardAwareScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.container}>
      {screen}
      <Section c={c}>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.replace(/[\r\n]+/g, ' '))}
          placeholder={statewide ? 'Name, e.g. Peer Support' : 'Name, e.g. Duty Officer phone'}
          placeholderTextColor={c.textMuted}
          maxLength={MAX_NAME}
          autoFocus={!id}
          accessibilityLabel="Name"
          style={[styles.nameInput, { color: c.text, borderColor: c.border }]}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="What it’s for, or when to use it (optional)"
          placeholderTextColor={c.textMuted}
          multiline
          maxLength={MAX_DESCRIPTION}
          accessibilityLabel="Description"
          style={[styles.descriptionInput, { color: c.text }]}
        />
      </Section>
      <Text style={[styles.note, { color: c.textMuted }]}>{audience}</Text>

      <Section title="PHONE" c={c}>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          placeholder="Optional, e.g. 0400 000 000"
          placeholderTextColor={c.textMuted}
          keyboardType="phone-pad"
          accessibilityLabel="Phone number"
          style={[styles.input, { color: c.text, borderColor: c.border }, styles.divided]}
        />
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: hasPhone ? c.text : c.textMuted }]}>
            Can receive text messages
          </Text>
          <Switch
            value={hasPhone && phoneCanSms}
            onValueChange={setPhoneCanSms}
            disabled={!hasPhone}
            accessibilityLabel="Can receive text messages"
          />
        </View>
        <Text style={[styles.hint, { color: c.textMuted }]}>
          Turn this off for a landline, so Tally only offers to call it.
        </Text>
      </Section>

      <Section title="EMAIL" c={c}>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Optional"
          placeholderTextColor={c.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={MAX_EMAIL}
          accessibilityLabel="Email address"
          style={[styles.input, { color: c.text }]}
        />
      </Section>

      {existing ? (
        <HistoryLink entityType="shared_contact" inSheet id={existing.id} title={existing.name} c={c} />
      ) : null}
      {existing ? (
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          style={({ pressed }) => [styles.delete, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={{ color: c.danger, fontSize: 16, fontWeight: '600' }}>Delete contact</Text>
        </Pressable>
      ) : null}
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
  note: { fontSize: 13, marginTop: -14, marginHorizontal: 12 },
  input: { fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  switchLabel: { flex: 1, fontSize: 16 },
  hint: { fontSize: 13, paddingHorizontal: 14, paddingBottom: 12 },
  delete: { alignItems: 'center', padding: 14, borderRadius: 12 },
});
