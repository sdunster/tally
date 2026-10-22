import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState, type ComponentProps } from 'react';
import { Alert, Linking, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { contacts, type Contact } from '@/mocks/contacts';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

async function open(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Not available', 'This device can’t open that link.');
  }
}

function ActionButton({
  icon,
  label,
  onPress,
  c,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  c: Palette;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={c.accent} />
    </Pressable>
  );
}

function ContactRow({ contact, c }: { contact: Contact; c: Palette }) {
  const tel = contact.phone.replace(/\s/g, '');
  return (
    <View style={[styles.row, { backgroundColor: c.surface }]}>
      <Avatar name={contact.name} size={42} />
      <View style={styles.rowText}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {contact.name}
        </Text>
        <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
          {contact.role} · {contact.phone}
        </Text>
      </View>
      <ActionButton icon="call" label={`Call ${contact.name}`} onPress={() => open(`tel:${tel}`)} c={c} />
      <ActionButton icon="chatbubble" label={`Message ${contact.name}`} onPress={() => open(`sms:${tel}`)} c={c} />
      <ActionButton icon="mail" label={`Email ${contact.name}`} onPress={() => open(`mailto:${contact.email}`)} c={c} />
    </View>
  );
}

export default function Contacts() {
  const c = usePalette();
  const [query, setQuery] = useState('');

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? contacts.filter((x) =>
          [x.name, x.role, x.phone.replace(/\s/g, ''), x.email].some((f) => f.toLowerCase().includes(q)),
        )
      : contacts;
    const groups = new Map<string, Contact[]>();
    for (const contact of filtered) {
      const letter = contact.name[0].toUpperCase();
      groups.set(letter, [...(groups.get(letter) ?? []), contact]);
    }
    return [...groups].map(([title, data]) => ({ title, data }));
  }, [query]);

  return (
    <SectionList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      sections={sections}
      keyExtractor={(item) => item.id}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="search" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, role or number"
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
          />
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.empty, { color: c.textMuted }]}>No members match “{query}”.</Text>
      }
      renderSectionHeader={({ section }) => (
        <Text style={[styles.section, { color: c.textMuted }]}>{section.title}</Text>
      )}
      renderItem={({ item }) => <ContactRow contact={item} c={c} />}
      ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 24 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  section: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
  action: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
});
