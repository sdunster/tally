import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { ContactActions } from '@/components/ContactActions';
import type { Palette } from '@/theme/colors';

import type { ContactRow } from './db';
import { displayName } from './types';

// One member in a list: name, title and unit, with call, text and email buttons. Tapping
// it opens their details. `note` is an extra line in the accent colour, such as who is on
// call; `showUnit` can be turned off where every row is from the same unit.
export const ContactListItem = memo(function ContactListItem({
  contact,
  note,
  showUnit = true,
  c,
}: {
  contact: ContactRow;
  note?: string;
  showUnit?: boolean;
  c: Palette;
}) {
  const name = displayName(contact);
  const sub = [contact.title, showUnit ? contact.unit : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/contact', params: { id: contact.id } })}
      accessibilityRole="button"
      accessibilityLabel={[name, sub].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <Avatar name={name} size={42} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        {note ? (
          <Text style={[styles.sub, { color: c.accent }]} numberOfLines={1}>
            {note}
          </Text>
        ) : null}
        {sub ? (
          <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <ContactActions name={name} mobile={contact.mobile} email={contact.email} c={c} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  text: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
});
