import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { useJoinApi, useRefreshWhileVisible } from '@/join/hooks';
import { filterLocations, locationState } from '@/join/onboarding';
import type { InstanceLocation } from '@/join/types';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';
import { useUnits } from '@/units/UnitsContext';

// Search the organisation's units and ask to join one; its admins are told and approve or
// decline. Refreshes while open, so an approval shows up.
export default function RequestToJoin() {
  const c = usePalette();
  const api = useJoinApi();
  const { refreshProfile, onboarding } = useAuth();
  const { reload } = useUnits();
  const { instanceId } = useLocalSearchParams<{ instanceId: string }>();
  const [locations, setLocations] = useState<InstanceLocation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // Requests made here, until the list loaded from the API shows them.
  const [requested, setRequested] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const waiting = onboarding.find((o) => o.instance.id === instanceId)?.joinRequests.length ?? 0;

  const load = useCallback(async () => {
    try {
      setLocations(await api.instanceLocations(instanceId));
      setError(null);
      void reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load the units');
    }
  }, [api, instanceId, reload]);
  useRefreshWhileVisible(load);

  const request = async (location: InstanceLocation) => {
    setBusyId(location.id);
    try {
      await api.requestToJoin(location.id);
      setRequested((ids) => new Set(ids).add(location.id));
      await refreshProfile();
    } catch (e) {
      showError('Couldn’t send the request', e);
    } finally {
      setBusyId(null);
    }
  };

  if (!locations) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={() => void load()} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const shown = filterLocations(locations, search);
  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={shown}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <View style={styles.header}>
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
          {waiting > 0 ? (
            <Pressable
              onPress={() => router.push({ pathname: '/onboarding/waiting', params: { instanceId } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 15, fontWeight: '600' }}>Waiting for approval ({waiting})</Text>
            </Pressable>
          ) : null}
          {error ? <Text style={{ color: c.danger, fontSize: 14 }}>{error}</Text> : null}
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.empty, { color: c.textMuted }]}>
          {search.trim() ? `No units match “${search.trim()}”.` : 'No units have been created yet.'}
        </Text>
      }
      renderItem={({ item, index }) => {
        const state = locationState(item, requested);
        const last = index === shown.length - 1;
        return (
          <View
            style={[
              styles.item,
              { backgroundColor: c.surface },
              index === 0 && styles.firstItem,
              last && styles.lastItem,
              !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Ionicons name="people" size={18} color={c.textMuted} />
            <Text style={[styles.itemText, { color: c.text }]}>{item.name}</Text>
            {state === 'member' ? (
              <Text style={[styles.state, { color: c.textMuted }]}>Member</Text>
            ) : state === 'requested' ? (
              <Text style={[styles.state, { color: c.textMuted }]}>Requested</Text>
            ) : busyId === item.id ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Pressable
                onPress={() => void request(item)}
                disabled={busyId !== null}
                accessibilityRole="button"
                accessibilityLabel={`Request to join ${item.name}`}
                hitSlop={8}
              >
                <Text style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>Request</Text>
              </Pressable>
            )}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, paddingBottom: 48 },
  header: { gap: 12, marginBottom: 16 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  itemText: { flex: 1, fontSize: 16 },
  state: { fontSize: 15 },
  empty: { textAlign: 'center', fontSize: 15 },
});
