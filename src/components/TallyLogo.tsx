import { StyleSheet, View } from 'react-native';

// Four upright strokes crossed by a diagonal: a tally of five.
export function TallyLogo({ size = 120 }: { size?: number }) {
  const stroke = size * 0.07;
  const height = size * 0.46;
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.24 }]}>
      <View style={[styles.marks, { gap: size * 0.08 }]}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.mark, { width: stroke, height, borderRadius: stroke / 2 }]} />
        ))}
      </View>
      <View
        style={[
          styles.mark,
          styles.slash,
          { width: stroke, height: height * 1.35, borderRadius: stroke / 2 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: '#F47B20', alignItems: 'center', justifyContent: 'center' },
  marks: { flexDirection: 'row' },
  mark: { backgroundColor: '#FFFFFF' },
  slash: { position: 'absolute', transform: [{ rotate: '62deg' }] },
});
