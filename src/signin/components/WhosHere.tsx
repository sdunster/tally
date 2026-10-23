import { StyleSheet, Text, useColorScheme, View } from 'react-native';

import { formatElapsed, signInColor } from '@/signin/time';
import type { WhosHereEntry } from '@/signin/types';
import { usePalette } from '@/theme/useTheme';

// Who is signed in at the member's unit, like the kiosk's "Who's here" list. `now` is shared
// with the screen so one timer ticks every row.
export function WhosHere({ entries, unit, now }: { entries: WhosHereEntry[]; unit: string; now: number }) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';

  return (
    <View style={styles.section}>
      <Text style={[styles.heading, { color: c.text }]} accessibilityRole="header">
        Who’s here · {entries.length}
      </Text>
      {entries.length === 0 ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>Nobody is signed in at {unit}.</Text>
      ) : (
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          {entries.map((entry, i) => {
            const elapsed = now - entry.startTime;
            return (
              <View
                key={entry.id}
                style={[
                  styles.row,
                  i > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: c.border,
                  },
                ]}
              >
                <View style={styles.name}>
                  <Text style={[styles.nameText, { color: c.text }]} numberOfLines={1}>
                    {entry.name}
                  </Text>
                  {entry.isMe ? <Text style={[styles.tag, { color: c.textMuted }]}>(you)</Text> : null}
                  {entry.guest ? (
                    <Text style={[styles.guest, { color: c.textMuted, backgroundColor: c.surfaceAlt }]}>Guest</Text>
                  ) : null}
                </View>
                <Text style={[styles.elapsed, { color: signInColor(elapsed, c, dark) }]}>{formatElapsed(elapsed)}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8, marginTop: 8 },
  heading: { fontSize: 18, fontWeight: '600' },
  empty: { fontSize: 16 },
  card: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
  },
  name: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameText: { fontSize: 16, flexShrink: 1 },
  tag: { fontSize: 14 },
  guest: {
    fontSize: 12,
    fontWeight: '600',
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  elapsed: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
