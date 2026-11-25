import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import type { Palette } from '@/theme/colors';

import { isMember, partyKey } from './logic';
import type { Party } from './types';

// The people on a task or reservation, each removable, then the rows that add more: one
// opening the picker, and one adding yourself while you aren't there. `max` hides both
// once the list is full.
export function PartyList({
  parties,
  myId,
  addLabel,
  meLabel,
  removeLabel,
  max,
  onAdd,
  onAddMe,
  onRemove,
  c,
}: {
  parties: Party[];
  myId: string | null;
  addLabel: string;
  meLabel: string;
  // e.g. "Unassign": read out before the name.
  removeLabel: string;
  max: number;
  onAdd: () => void;
  // Null when you can't be added (signed out).
  onAddMe: (() => void) | null;
  onRemove: (party: Party) => void;
  c: Palette;
}) {
  const showMe = !!onAddMe && !parties.some((p) => isMember(p, myId));
  const actions =
    parties.length < max
      ? [
          { key: 'add', icon: 'person-add' as const, label: addLabel, onPress: onAdd },
          ...(showMe ? [{ key: 'me', icon: 'person' as const, label: meLabel, onPress: onAddMe! }] : []),
        ]
      : [];
  return (
    <>
      {parties.map((p, i) => (
        <View
          key={partyKey(p)}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
        >
          <PartyAvatar party={p} c={c} />
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {p.name}
            {isMember(p, myId) ? <Text style={{ color: c.textMuted }}> (you)</Text> : null}
            {p.kind === 'CONTACT' ? <Text style={{ color: c.textMuted }}> · contact</Text> : null}
          </Text>
          <Pressable
            onPress={() => onRemove(p)}
            accessibilityRole="button"
            accessibilityLabel={`${removeLabel} ${p.name}`}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={22} color={c.textMuted} />
          </Pressable>
        </View>
      ))}
      {actions.map((row, i) => (
        <Pressable
          key={row.key}
          onPress={row.onPress}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.manage,
            (parties.length > 0 || i > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            { opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Ionicons name={row.icon} size={16} color={c.accent} />
          <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>{row.label}</Text>
        </Pressable>
      ))}
    </>
  );
}

// A member's or contact's initials, or a text icon for free text.
export function PartyAvatar({ party, size = 32, c }: { party: Party; size?: number; c: Palette }) {
  if (party.kind !== 'TEXT') return <Avatar name={party.name} size={size} />;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.surfaceAlt,
      }}
    >
      <Ionicons name="text" size={size / 2} color={c.textMuted} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  name: { flex: 1, fontSize: 16 },
  manage: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12 },
});
