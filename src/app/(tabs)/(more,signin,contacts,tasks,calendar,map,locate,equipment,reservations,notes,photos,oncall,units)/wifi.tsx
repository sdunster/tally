import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useFocusedOnce } from '@/tabs/focus';
import { usePalette } from '@/theme/useTheme';
import { useWifi } from '@/wifi/WifiContext';

// The WiFi networks from SESLogin, by title. See "WiFi" in README.md.
export default function Wifi() {
  const c = usePalette();
  const { networks, error, refreshing, refresh, refreshIfStale } = useWifi();
  // The spinner shows only for a pull, not for the check on opening: starting it from code
  // on iOS can leave the stack's large-title header stretched, a gap above every screen.
  const [pulled, setPulled] = useState(false);

  // Opening WiFi checks for changes if it's been a day; the list downloads again only if
  // there are any. Not until it's shown: as a tab, the screen mounts at launch.
  const shown = useFocusedOnce();
  useEffect(() => {
    if (shown) refreshIfStale();
  }, [shown, refreshIfStale]);

  const pull = async () => {
    setPulled(true);
    await refresh();
    setPulled(false);
  };

  if (!networks) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={networks}
      keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={pulled && refreshing} onRefresh={pull} />}
      ListEmptyComponent={
        error ? undefined : (
          <Text style={[styles.empty, { color: c.textMuted }]}>No WiFi networks have been set up in SESLogin.</Text>
        )
      }
      ListFooterComponent={error ? <Text style={[styles.empty, { color: c.danger }]}>{error}</Text> : undefined}
      renderItem={({ item, index }) => (
        <Pressable
          onPress={() => router.push({ pathname: '/wifi-network', params: { id: item.id } })}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
            index === 0 && styles.first,
            index === networks.length - 1 && styles.last,
          ]}
        >
          <Ionicons name={item.security === 'nopass' ? 'wifi-outline' : 'wifi'} size={22} color={c.accent} />
          <View
            style={[styles.rowBody, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}
          >
            <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14 },
  first: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  last: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, paddingRight: 14 },
  title: { flex: 1, fontSize: 16 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32, paddingHorizontal: 16 },
});
