import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Settings that belong to a unit rather than to you. With more than one unit shown, choose which
// first; with one, go straight to it.
export default function UnitSettings() {
  const c = usePalette();
  const { units, filterUnits, error, reload } = useUnits();
  const shown = filterUnits(units);

  if (!shown) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  if (shown.length === 1) {
    return <Redirect href={{ pathname: '/profile/unit-sop', params: { locationId: shown[0].id } }} />;
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {shown.length === 0 ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>You don’t have any units.</Text>
      ) : (
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: c.surface }]}>
            {shown.map((unit, i) => (
              <Pressable
                key={unit.id}
                onPress={() => router.push({ pathname: '/profile/unit-sop', params: { locationId: unit.id } })}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.row,
                  i < shown.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Ionicons name="people" size={18} color={c.textMuted} />
                <Text style={[styles.rowLabel, { color: c.text }]}>{unit.name}</Text>
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              </Pressable>
            ))}
          </View>
          <Text style={[styles.footnote, { color: c.textMuted }]}>
            Choose a unit to set up. Only the units chosen under Units are listed.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, paddingBottom: 48 },
  section: { gap: 6 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { flex: 1, fontSize: 16 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  empty: { textAlign: 'center', fontSize: 15 },
});
