import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Show the search box once the list is too long to scan.
const SEARCH_FROM = 8;

// Choose which units the rest of the app shows: all of them, or just some. Super users
// can access every unit, so this keeps their pickers to the units they work with.
export default function UnitsSettings() {
  const c = usePalette();
  const { units, primaryUnitId, error, selectedIds, setSelectedIds, reload } = useUnits();
  const [search, setSearch] = useState('');

  if (!units || selectedIds === undefined) {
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

  // Drop units the user can no longer access. If none are left, that's the same as all.
  const chosen = selectedIds ? selectedIds.filter((id) => units.some((u) => u.id === id)) : [];
  const all = chosen.length === 0;

  // Store "all" as null so units the user gains later show up too.
  const save = (ids: string[]) => setSelectedIds(ids.length === 0 || ids.length === units.length ? null : ids);

  const setAll = (on: boolean) => {
    if (on) setSelectedIds(null);
    else save([(units.find((u) => u.id === primaryUnitId) ?? units[0]).id]);
  };

  const toggle = (id: string) => {
    // While showing all units, tapping one narrows the app to just that unit.
    if (all) return save([id]);
    if (chosen.includes(id)) {
      // Keep at least one; turn on "All units" to clear the choice.
      if (chosen.length > 1) save(chosen.filter((x) => x !== id));
    } else {
      save([...chosen, id]);
    }
  };

  const query = search.trim().toLowerCase();
  const shown = query ? units.filter((u) => u.name.toLowerCase().includes(query)) : units;

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(u) => u.id}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.section}>
            <View style={[styles.item, styles.firstItem, styles.lastItem, { backgroundColor: c.surface }]}>
              <Text style={[styles.itemText, { color: c.text }]}>All units</Text>
              <Switch
                value={all}
                onValueChange={setAll}
                trackColor={{ true: c.accent }}
                accessibilityLabel="Show all units"
              />
            </View>
            <Text style={[styles.footnote, { color: c.textMuted }]}>
              {all
                ? `Tasks, Notes, On Call, Equipment and the Map show all ${units.length} of your units. Tap a unit to show only that one.`
                : `Tasks, Notes, On Call, Equipment and the Map show ${chosen.length} of your ${units.length} units.`}
            </Text>
          </View>
          <View style={[styles.item, styles.firstItem, styles.lastItem, { backgroundColor: c.surface }]}>
            <Pressable onPress={() => router.push('/onboarding')} accessibilityRole="button" style={styles.joinRow}>
              <Ionicons name="add-circle" size={18} color={c.accent} />
              <Text style={[styles.itemText, { color: c.accent }]}>Join or create a unit</Text>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </Pressable>
          </View>
          {units.length >= SEARCH_FROM ? (
            <View style={[styles.search, { backgroundColor: c.surface }]}>
              <Ionicons name="search" size={18} color={c.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search units"
                placeholderTextColor={c.textMuted}
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel="Search units by name"
                style={[styles.searchInput, { color: c.text }]}
              />
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={<Text style={[styles.empty, { color: c.textMuted }]}>No units match “{search.trim()}”.</Text>}
      renderItem={({ item, index }) => {
        const selected = all || chosen.includes(item.id);
        const last = index === shown.length - 1;
        return (
          <Pressable
            onPress={() => toggle(item.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            style={({ pressed }) => [
              styles.item,
              { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
              index === 0 && styles.firstItem,
              last && styles.lastItem,
              !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Ionicons name="people" size={18} color={c.textMuted} />
            <Text style={[styles.itemText, { color: c.text }]}>{item.name}</Text>
            {selected ? <Ionicons name="checkmark" size={20} color={all ? c.textMuted : c.accent} /> : null}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, paddingBottom: 48 },
  header: { gap: 20, marginBottom: 20 },
  section: { gap: 6 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  joinRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemText: { flex: 1, fontSize: 16 },
  empty: { textAlign: 'center', fontSize: 15 },
});
