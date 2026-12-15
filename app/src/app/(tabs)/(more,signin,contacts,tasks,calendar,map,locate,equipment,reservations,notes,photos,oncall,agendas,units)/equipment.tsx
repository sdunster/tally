import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { StatusBadge } from '@/equipment/StatusBadge';
import { typeInfo, type Equipment } from '@/equipment/types';
import { formatWhen } from '@/equipment/time';
import { matches, useEquipment } from '@/equipment/useEquipment';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

function EquipmentRow({ item, c }: { item: Equipment; c: Palette }) {
  const type = typeInfo(item.type);
  const meta = [type.label, item.lastCheckedAt ? `Checked ${formatWhen(item.lastCheckedAt)}` : null].filter(Boolean);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/equipment-item', params: { id: item.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${type.label}. Open`}
      style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.icon, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name={type.icon} size={20} color={c.textMuted} />
      </View>
      <View style={styles.rowBody}>
        <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
          {item.name}
        </Text>
        <Text style={[styles.meta, { color: c.textMuted }]} numberOfLines={1}>
          {meta.join('  ·  ')}
        </Text>
      </View>
      <StatusBadge status={item.status} c={c} />
    </Pressable>
  );
}

export default function EquipmentList() {
  const c = usePalette();
  const { location, locations, error: contextError, reload } = useEquipmentContext();
  const { items, error, refreshing, refresh } = useEquipment();
  const { online } = useOffline();
  const [search, setSearch] = useState('');
  const shown = items?.filter((e) => matches(e, search)) ?? [];

  const header = (
    <Stack.Screen
      options={{
        title: 'Equipment',
        headerRight: () =>
          location && online ? (
            <Pressable
              onPress={() => router.push('/equipment-edit')}
              accessibilityRole="button"
              accessibilityLabel="Add equipment"
              hitSlop={8}
            >
              <Ionicons name="add" size={28} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.empty, { color: c.textMuted }]}>You don’t belong to any units yet.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(e) => e.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <OfflineNotice />
          <Pressable
            onPress={() => router.push('/equipment-select')}
            accessibilityRole="button"
            accessibilityLabel={`Showing equipment at ${location.name}. Change`}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
              {location.name}
            </Text>
            <Ionicons name="chevron-down" size={18} color={c.textMuted} />
          </Pressable>
          <SopNoteBanner locationId={location.id} place="EQUIPMENT" />
          <View style={[styles.search, { backgroundColor: c.surface }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search equipment"
              placeholderTextColor={c.textMuted}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search equipment by name or description"
              style={[styles.searchInput, { color: c.text }]}
            />
          </View>
        </View>
      }
      ListEmptyComponent={
        items === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ??
              (search.trim() ? `No equipment matches “${search.trim()}”.` : 'No equipment yet. Add some with +.')}
          </Text>
        )
      }
      renderItem={({ item }) => <EquipmentRow item={item} c={c} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 8 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12 },
  icon: { width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '500' },
  meta: { fontSize: 13 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
