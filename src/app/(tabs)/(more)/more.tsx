import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { apps, type MiniApp } from '@/mocks/apps';
import { usePalette } from '@/theme/useTheme';

const COLUMNS = 3;

export default function More() {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const tile = Math.min(76, (width - 32) / COLUMNS - 36);

  const onPress = (app: MiniApp) => {
    if (app.href) {
      router.push(app.href);
      return;
    }
    Alert.alert(app.name, 'Coming soon to Tally.');
  };

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.grid}
      contentInsetAdjustmentBehavior="automatic"
      data={apps}
      numColumns={COLUMNS}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onPress(item)}
          accessibilityRole="button"
          accessibilityLabel={item.href ? item.name : `${item.name}, coming soon`}
          style={({ pressed }) => [styles.cell, { opacity: pressed ? 0.6 : 1 }]}
        >
          <View
            style={[styles.icon, { width: tile, height: tile, borderRadius: tile * 0.26, backgroundColor: item.color }]}
          >
            <Ionicons name={item.icon} size={tile * 0.46} color="#FFFFFF" />
            {!item.href && (
              <View style={[styles.soon, { backgroundColor: c.surfaceAlt, borderColor: c.background }]}>
                <Text style={[styles.soonText, { color: c.textMuted }]}>Soon</Text>
              </View>
            )}
          </View>
          <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
            {item.name}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  grid: { paddingHorizontal: 16, paddingVertical: 20 },
  cell: { flex: 1 / COLUMNS, alignItems: 'center', marginBottom: 24, gap: 8 },
  icon: { alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '500' },
  soon: {
    position: 'absolute',
    top: -6,
    right: -10,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: 2,
  },
  soonText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 },
});
