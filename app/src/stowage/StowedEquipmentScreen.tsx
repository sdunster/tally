import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { StatusBadge } from '@/equipment/StatusBadge';
import type { Equipment } from '@/equipment/types';
import { OfflineNotice } from '@/offline/OfflineNotice';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

import { categoryInfo } from './categories';
import { byPlace, matchesStowed, placesText } from './places';
import type { StowedItem } from './types';

type Loaded = {
  id: string;
  vehicle: Equipment;
  items: StowedItem[];
  // The unit's equipment, for the status of what it tracks.
  tracked: Map<string, Equipment>;
};

const StowedRow = memo(function StowedRow({
  item,
  quantity,
  where,
  tracked,
  highlighted,
  c,
}: {
  item: StowedItem;
  quantity: number | null;
  // Where it is, when the row isn't under its locker.
  where?: string;
  tracked: Equipment | undefined;
  highlighted: boolean;
  c: Palette;
}) {
  const category = categoryInfo(item.category);
  const detail = [where, item.category ? category.label : null].filter(Boolean).join('  ·  ');
  const body = (
    <>
      <Ionicons name={category.icon} size={20} color={c.textMuted} />
      <View style={styles.rowBody}>
        <Text style={[styles.name, { color: c.text }]}>{item.name}</Text>
        {detail ? <Text style={[styles.detail, { color: c.textMuted }]}>{detail}</Text> : null}
        {item.notes ? <Text style={[styles.detail, { color: c.textMuted }]}>{item.notes}</Text> : null}
        {tracked ? <StatusBadge status={tracked.status} c={c} /> : null}
      </View>
      {quantity != null ? (
        <Text accessibilityLabel={`Quantity ${quantity}`} style={[styles.quantity, { color: c.text }]}>
          ×{quantity.toLocaleString('en-AU')}
        </Text>
      ) : null}
      {tracked ? <Ionicons name="chevron-forward" size={16} color={c.textMuted} /> : null}
    </>
  );
  const row = [styles.row, { backgroundColor: highlighted ? c.surfaceAlt : c.surface }];
  if (!tracked) return <View style={row}>{body}</View>;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/equipment-item', params: { id: tracked.id } })}
      accessibilityRole="button"
      accessibilityHint="Opens its equipment record"
      style={({ pressed }) => [row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {body}
    </Pressable>
  );
});

// Everything stowed on a vehicle, by locker. `itemId` is one to show first, when it was
// opened from a search result or from the item itself.
export function StowedEquipmentScreen({ id, itemId }: { id: string; itemId?: string }) {
  const c = usePalette();
  const { api, version } = useEquipmentContext();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(
    () =>
      api
        .get(id)
        .then(async (vehicle): Promise<Loaded | null> => {
          if (!vehicle) return null;
          const [items, equipment] = await Promise.all([api.stowedOn(vehicle), api.list(vehicle.locationId)]);
          return { id, vehicle, items, tracked: new Map(equipment.map((e) => [e.id, e])) };
        })
        .then(
          (found) => {
            setLoaded(found);
            setError(found ? null : 'This equipment has been deleted.');
          },
          (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load what’s stowed here'),
        ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const current = loaded?.id === id ? loaded : null;
  const query = search.trim();
  const sections = useMemo(
    () => byPlace((current?.items ?? []).filter((item) => matchesStowed(item, query))),
    [current?.items, query],
  );
  const opened = query ? undefined : current?.items.find((item) => item.id === itemId);
  const trackedBy = (item: StowedItem) =>
    item.equipmentId == null ? undefined : current?.tracked.get(item.equipmentId);

  return (
    <>
      <Stack.Screen options={{ title: current ? `${current.vehicle.name} stowage` : 'Stowed equipment' }} />
      <SectionList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        renderScrollComponent={renderKeyboardAwareScrollView}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        initialNumToRender={20}
        sections={sections}
        keyExtractor={({ item }) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <OfflineNotice />
            <View style={[styles.search, { backgroundColor: c.surface }]}>
              <Ionicons name="search" size={18} color={c.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Filter by item or locker"
                placeholderTextColor={c.textMuted}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel="Filter by item or locker"
                style={[styles.searchInput, { color: c.text }]}
              />
            </View>
            {current && error ? <Text style={[styles.message, { color: c.danger }]}>{error}</Text> : null}
            {opened ? (
              <View style={[styles.opened, { borderColor: c.accent }]}>
                <StowedRow
                  item={opened}
                  quantity={null}
                  where={placesText(opened.places)}
                  tracked={trackedBy(opened)}
                  highlighted={false}
                  c={c}
                />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !current && !error ? (
            <ActivityIndicator color={c.accent} style={styles.empty} />
          ) : (
            <View style={styles.empty}>
              <Text style={[styles.message, { color: !current ? c.danger : c.textMuted }]}>
                {!current ? error : query ? `Nothing here matches “${query}”.` : 'Nothing is listed as stowed here.'}
              </Text>
              {!current ? (
                <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
                  <Text style={[styles.retry, { color: c.accent }]}>Try again</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[styles.section, { color: c.textMuted }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item: { item, quantity } }) => (
          <StowedRow item={item} quantity={quantity} tracked={trackedBy(item)} highlighted={item.id === itemId} c={c} />
        )}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: c.border }]} />}
      />
    </>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 32 },
  header: { gap: 12, padding: 16, paddingBottom: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  opened: { borderWidth: 2, borderRadius: 12, overflow: 'hidden' },
  section: { fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 46 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rowBody: { flex: 1, gap: 3, alignItems: 'flex-start' },
  name: { fontSize: 15, fontWeight: '500' },
  detail: { fontSize: 13 },
  quantity: { fontSize: 15, fontWeight: '600' },
  empty: { marginTop: 32, gap: 12, alignItems: 'center', paddingHorizontal: 24 },
  message: { textAlign: 'center', fontSize: 15 },
  retry: { fontWeight: '600', fontSize: 16 },
});
