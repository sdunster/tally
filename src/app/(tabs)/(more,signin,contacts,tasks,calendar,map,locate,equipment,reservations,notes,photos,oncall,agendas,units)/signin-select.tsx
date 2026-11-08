import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSignInContext } from '@/signin/SignInContext';
import { usePalette } from '@/theme/useTheme';

// Pick which unit Sign in signs in at, for a member who can use more than one.
export default function SelectSignInUnit() {
  const c = usePalette();
  const { units, primaryUnitId, locationId, select } = useSignInContext();
  const current = locationId ?? primaryUnitId;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen
        options={{
          title: 'Sign in at',
          headerRight: () => (
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          ),
        }}
      />
      {!units ? (
        <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={units}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          keyExtractor={(u) => u.id}
          renderItem={({ item, index }) => {
            const selected = current === item.id;
            const last = index === units.length - 1;
            return (
              <Pressable
                onPress={() => {
                  select(item.id);
                  router.back();
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.item,
                  { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
                  index === 0 && styles.firstItem,
                  last && styles.lastItem,
                  !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Text style={[styles.itemText, { color: c.text }]}>{item.name}</Text>
                {item.id === primaryUnitId ? <Text style={{ color: c.textMuted, fontSize: 14 }}>Your unit</Text> : null}
                {selected ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  itemText: { flex: 1, fontSize: 16 },
});
