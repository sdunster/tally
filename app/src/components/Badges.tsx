import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

const GAP = 3;

// What a badge is for, which sets its colour: flood blue, storm orange, rescue red,
// search green. Others are muted.
export type BadgeTone = 'flood' | 'storm' | 'rescue' | 'search';

function toneColor(tone: BadgeTone | undefined, c: Palette): string {
  switch (tone) {
    case 'flood':
      return c.info;
    case 'storm':
      return c.orange;
    case 'rescue':
      return c.danger;
    case 'search':
      return c.green;
    default:
      return c.textMuted;
  }
}

// Widths already measured, by label, shared by every row so a list scrolling into new
// rows can truncate them on their first layout.
const known: Record<string, number> = {};

// A line of short labels, such as "FRIW GLR VR", each a small solid box with its letters
// cut out: drawn in `background`, the colour of the row behind it. Boxes that don't fit
// give way to an ellipsis. It takes the rest of the line it's in. `tones` sets each box's
// colour, by its label.
export function Badges({
  labels,
  tones,
  background,
  c,
}: {
  labels: string[];
  tones?: Record<string, BadgeTone | undefined>;
  background: string;
  c: Palette;
}) {
  const [width, setWidth] = useState<number | null>(null);
  const [sizes, setSizes] = useState<Record<string, number>>(() => ({ ...known }));
  const [ellipsis, setEllipsis] = useState(known['…'] ?? 0);

  const measure = (label: string) => (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    known[label] = w;
    setSizes((s) => (s[label] === w ? s : { ...s, [label]: w }));
  };

  // How many boxes to show: all of them until everything is measured, then as many as
  // fit with room left for the ellipsis.
  let shown = labels.length;
  if (width != null && labels.every((l) => sizes[l] != null)) {
    const widthOf = (n: number) => labels.slice(0, n).reduce((sum, l, i) => sum + sizes[l] + (i ? GAP : 0), 0);
    if (widthOf(shown) > width) {
      while (shown > 0 && widthOf(shown) + GAP + ellipsis > width) shown--;
    }
  }
  const truncated = shown < labels.length;

  return (
    <View style={styles.badges} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {labels.slice(0, shown).map((l) => (
        <View key={l} onLayout={measure(l)} style={[styles.badge, { backgroundColor: toneColor(tones?.[l], c) }]}>
          <Text style={[styles.badgeText, { color: background }]}>{l}</Text>
        </View>
      ))}
      <Text
        onLayout={(e) => {
          known['…'] = e.nativeEvent.layout.width;
          setEllipsis(e.nativeEvent.layout.width);
        }}
        style={[styles.ellipsis, { color: c.textMuted }, !truncated && styles.hidden]}
      >
        …
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badges: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: GAP, overflow: 'hidden' },
  badge: { borderRadius: 3, paddingHorizontal: 3, paddingVertical: 1, flexShrink: 0 },
  badgeText: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
  ellipsis: { fontSize: 13, flexShrink: 0 },
  hidden: { position: 'absolute', opacity: 0 },
});
