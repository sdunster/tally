import { StyleSheet, Text, View } from 'react-native';

import { Badges } from '@/components/Badges';
import type { Palette } from '@/theme/colors';

import type { ShortAccreditation } from './accreditations';

// Two lines under a unit's name: "12 members", then its accreditations as badges
// ("[FRIW] [GLR] [VR]").
export function UnitSubtitle({
  members,
  accreditations,
  background,
  c,
}: {
  members: number | undefined;
  accreditations: ShortAccreditation[];
  background: string;
  c: Palette;
}) {
  const label = [
    members != null ? `${members} ${members === 1 ? 'member' : 'members'}` : null,
    accreditations.length ? accreditations.map((a) => a.type).join(', ') : null,
  ]
    .filter(Boolean)
    .join('. ');
  if (!label) return null;

  return (
    <View accessible accessibilityLabel={label}>
      {members != null ? (
        <Text style={[styles.text, { color: c.textMuted }]} numberOfLines={1}>
          {members} {members === 1 ? 'member' : 'members'}
        </Text>
      ) : null}
      {accreditations.length ? (
        <View style={styles.badges}>
          <Badges
            labels={accreditations.map((a) => a.abbr)}
            tones={Object.fromEntries(accreditations.map((a) => [a.abbr, a.tone]))}
            background={background}
            c={c}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 13, marginTop: 2 },
  badges: { flexDirection: 'row', marginTop: 3 },
});
