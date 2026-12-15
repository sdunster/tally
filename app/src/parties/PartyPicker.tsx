import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  type SectionListData,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { usePickable } from '@/members/hooks';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

import { contactParty, memberParty, partyKey, searchParties, textParty } from './logic';
import { MAX_PARTY_TEXT, type Party } from './types';

// Shown and searched for as a name, but picked through `onNobody`.
const NOBODY: Party = { kind: 'TEXT', id: null, name: 'Nobody' };

type Section = { title: string; data: Party[] };

// Choose who to put on a task, on-call role, reservation or agenda topic: one of the
// unit's members, one of its own shared contacts, or whatever is typed, as free text.
// The members and contacts come from the server each time the picker opens, rather than
// the local contacts: saving the choice needs the server anyway, and the server knows who
// is in the unit now. `locationId` is the unit the thing being edited belongs to.
// `onNobody`, where no one is a choice too, offers that.
export function PartyPicker({
  visible,
  title,
  locationId,
  exclude,
  onPick,
  onNobody,
  onClose,
}: {
  visible: boolean;
  title: string;
  locationId: string | null;
  exclude: Party[];
  onPick: (party: Party) => void;
  onNobody?: () => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const { data, loading, error, retry } = usePickable(locationId, visible);
  const excluded = exclude.map(partyKey);
  const members = searchParties(
    (data?.members ?? []).map((m) => memberParty(m.personId, m.name)),
    query,
    excluded,
  );
  const contacts = searchParties(
    (data?.contacts ?? []).map((k) => contactParty(k.id, k.name)),
    query,
    excluded,
  );
  const sections: Section[] = [
    ...(members.length ? [{ title: 'Members', data: members }] : []),
    ...(contacts.length ? [{ title: 'Unit contacts', data: contacts }] : []),
  ];
  const typed = textParty(query.slice(0, MAX_PARTY_TEXT));
  const offerNobody = !!onNobody && searchParties([NOBODY], query).length > 0;
  const typedNobody = !!onNobody && typed?.name.toLowerCase() === NOBODY.name.toLowerCase();
  const offerText = !!typed && !typedNobody && !excluded.includes(partyKey(typed));

  const close = () => {
    setQuery('');
    onClose();
  };
  const pick = (party: Party) => {
    onPick(party);
    close();
  };

  const pickNobody = () => {
    onNobody?.();
    close();
  };

  const empty = (): React.ReactElement | undefined => {
    if (!locationId) return <Text style={[styles.empty, { color: c.textMuted }]}>Choose a unit first.</Text>;
    if (error && !data) {
      return (
        <View style={styles.errorBox}>
          <Text style={[styles.empty, { color: c.textMuted, marginTop: 0 }]}>
            Couldn’t load the unit’s members. Check your connection, or type a name to use it as text.
          </Text>
          <Pressable onPress={retry} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 16 }}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    if (!data || loading) return <ActivityIndicator color={c.textMuted} style={styles.spinner} />;
    if (offerText || (offerNobody && query.trim())) return undefined;
    return (
      <Text style={[styles.empty, { color: c.textMuted }]}>
        {query.trim() ? `No one matches “${query.trim()}”.` : 'There’s no one else in this unit to add.'}
      </Text>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.bar}>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Pressable onPress={close} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        </View>
        <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="search" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search, or type a name"
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoFocus
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="done"
            onSubmitEditing={() => {
              // Return picks the only match, else uses the text as typed.
              const found = [...members, ...contacts];
              if (found.length === 1 && !offerNobody) pick(found[0]);
              else if (found.length === 0 && offerNobody && typed) pickNobody();
              else if (offerText && typed) pick(typed);
            }}
            maxLength={MAX_PARTY_TEXT}
            accessibilityLabel="Search members and contacts, or type a name"
          />
          {loading && data ? <ActivityIndicator size="small" color={c.textMuted} /> : null}
        </View>
        <SectionList<Party, Section>
          sections={sections}
          keyExtractor={partyKey}
          renderScrollComponent={renderKeyboardAwareScrollView}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={
            <>
              {offerText && typed ? (
                <ChoiceRow
                  icon="text"
                  name={`Use “${typed.name}”`}
                  detail="As text, for someone not listed"
                  label={`Use “${typed.name}” as text`}
                  onPress={() => pick(typed)}
                  c={c}
                />
              ) : null}
              {offerNobody ? (
                <ChoiceRow
                  icon="remove-circle-outline"
                  name={NOBODY.name}
                  label="Choose nobody"
                  onPress={pickNobody}
                  c={c}
                />
              ) : null}
            </>
          }
          ListEmptyComponent={empty()}
          renderSectionHeader={({ section }: { section: SectionListData<Party, Section> }) => (
            <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{section.title.toUpperCase()}</Text>
          )}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => pick(item)}
              accessibilityRole="button"
              accessibilityLabel={`Choose ${item.name}`}
              style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
            >
              <Avatar name={item.name} size={36} />
              <Text style={[styles.name, { flex: 1, color: c.text }]} numberOfLines={1}>
                {item.name}
              </Text>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
        />
      </SafeAreaView>
    </Modal>
  );
}

// A choice that isn't one of the people listed.
function ChoiceRow({
  icon,
  name,
  detail,
  label,
  onPress,
  c,
}: {
  icon: 'text' | 'remove-circle-outline';
  name: string;
  detail?: string;
  label: string;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, styles.textRow, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.textIcon, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name={icon} size={18} color={c.textMuted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        {detail ? <Text style={[styles.sub, { color: c.textMuted }]}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 17, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  textRow: { marginBottom: 8 },
  textIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '500' },
  sub: { fontSize: 13, marginTop: 1 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15, paddingHorizontal: 16 },
  errorBox: { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 16 },
  spinner: { marginTop: 40 },
});
