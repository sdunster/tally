import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePhotosContext } from '@/photos/PhotosContext';
import { usePalette } from '@/theme/useTheme';

// Pick which unit's photos the Photos screen shows.
export default function SelectPhotos() {
  const c = usePalette();
  const { locations, location, select } = usePhotosContext();

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: 'Show photos for',
          headerRight: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      {!locations ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {locations.map((l, i) => {
              const selected = location?.id === l.id;
              return (
                <Pressable
                  key={l.id}
                  onPress={() => {
                    select(l.id);
                    router.back();
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.item,
                    { opacity: pressed ? 0.6 : 1 },
                    i < locations.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="people" size={18} color={c.textMuted} />
                  <Text style={[styles.itemText, { color: c.text }]}>{l.name}</Text>
                  {selected ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  card: { borderRadius: 12, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  itemText: { flex: 1, fontSize: 16 },
});
