import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { RoleCard } from '@/oncall/components/RoleCard';
import { useOnCall } from '@/oncall/OnCallContext';
import { useRoleContacts } from '@/oncall/useRoleContacts';
import { SopNoteBanner } from '@/sopnotes';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

export default function OnCall() {
  const c = usePalette();
  const { location, locations, roles, error, refreshing, refresh } = useOnCall();
  const { online } = useOffline();
  const contacts = useRoleContacts(roles);

  const header = (
    <Stack.Screen
      options={{
        title: 'On Call',
        headerRight: () =>
          location && online ? (
            <Pressable
              onPress={() => router.push('/oncall-role')}
              accessibilityRole="button"
              accessibilityLabel="New role"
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
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={refresh} accessibilityRole="button" hitSlop={8}>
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

  const several = (locations?.length ?? 0) > 1;

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={roles ?? []}
      keyExtractor={(r) => r.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <OfflineNotice />
          <Pressable
            onPress={() => router.push('/oncall-select')}
            disabled={!several}
            accessibilityRole="button"
            accessibilityLabel={several ? `Showing ${location.name}. Change unit` : location.name}
            style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="people" size={18} color={c.accent} />
            <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
              {location.name}
            </Text>
            {several ? <Ionicons name="chevron-down" size={18} color={c.textMuted} /> : null}
          </Pressable>
          <SopNoteBanner locationId={location.id} place="ON_CALL" />
        </View>
      }
      ListEmptyComponent={
        roles === null && !error ? (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        ) : (
          <Text style={[styles.empty, { color: error ? c.danger : c.textMuted }]}>
            {error ?? 'No on-call roles yet. Add one, such as Duty Officer, with +.'}
          </Text>
        )
      }
      renderItem={({ item }) => (
        <RoleCard
          role={item}
          contacts={contacts}
          showPhone={false}
          onPress={() => router.push({ pathname: '/oncall-item', params: { id: item.id } })}
          c={c}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  header: { gap: 12, marginBottom: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12 },
  pickerTitle: { flex: 1, fontSize: 16, fontWeight: '600' },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
