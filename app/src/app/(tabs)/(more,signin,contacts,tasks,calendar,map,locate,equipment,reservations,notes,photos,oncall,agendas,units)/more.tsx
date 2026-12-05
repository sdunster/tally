import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { Alert, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { enabledApps, moreApps, type MiniApp } from '@/apps/registry';
import { useInstanceFeatures } from '@/instance/InstanceFeaturesContext';
import { useTabBar } from '@/tabs/TabBarContext';
import { usePalette } from '@/theme/useTheme';

const COLUMNS = 3;

export default function More() {
  const c = usePalette();
  const { width } = useWindowDimensions();
  const tile = Math.min(76, (width - 32) / COLUMNS - 36);
  const { slots, openApp, pinApp, removeApp } = useTabBar();
  const { has, notesRetired } = useInstanceFeatures();

  const onPress = (app: MiniApp) => {
    if (app.screen || app.href) {
      openApp(app);
      return;
    }
    Alert.alert(app.name, 'Coming soon to Tally.');
  };

  // A shortcut for the Edit screen. Android shows at most three buttons in an alert.
  const onLongPress = (app: MiniApp) => {
    if (!app.tab) return;
    const slot = slots.find((s) => s.app === app.id);
    const cancel = { text: 'Cancel', style: 'cancel' as const };
    if (slot) {
      Alert.alert(app.name, undefined, [
        ...(slot.pinned ? [] : [{ text: 'Keep in Tab Bar', onPress: () => pinApp(app.id) }]),
        { text: 'Remove from Tab Bar', style: 'destructive', onPress: () => removeApp(app.id) },
        cancel,
      ]);
      return;
    }
    Alert.alert(app.name, undefined, [
      {
        text: 'Add to Tab Bar',
        onPress: () => {
          if (!pinApp(app.id)) {
            Alert.alert('The tab bar is full', 'Every tab is pinned. Unpin one to make room.', [
              { text: 'Edit Tab Bar', onPress: () => router.push('/tab-bar') },
              { text: 'OK', style: 'cancel' },
            ]);
          }
        },
      },
      cancel,
    ]);
  };

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.grid}
      contentInsetAdjustmentBehavior="automatic"
      data={enabledApps(moreApps, has, notesRetired)}
      numColumns={COLUMNS}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={
        <Stack.Screen
          options={{
            headerLeft: () => (
              <Pressable
                onPress={() => router.push('/tab-bar')}
                accessibilityRole="button"
                accessibilityLabel="Edit tab bar"
                hitSlop={8}
              >
                <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
              </Pressable>
            ),
          }}
        />
      }
      renderItem={({ item }) => {
        const built = Boolean(item.screen || item.href);
        return (
          <Pressable
            onPress={() => onPress(item)}
            onLongPress={() => onLongPress(item)}
            accessibilityRole="button"
            accessibilityLabel={built ? (item.beta ? `${item.name}, beta` : item.name) : `${item.name}, coming soon`}
            accessibilityHint={item.tab ? 'Long press to add or remove from the tab bar' : undefined}
            style={({ pressed }) => [styles.cell, { opacity: pressed ? 0.6 : 1 }]}
          >
            <View
              style={[
                styles.icon,
                { width: tile, height: tile, borderRadius: tile * 0.26, backgroundColor: item.color },
              ]}
            >
              <Ionicons name={item.icon} size={tile * 0.46} color="#FFFFFF" />
              {!built && (
                <View style={[styles.soon, { backgroundColor: c.surfaceAlt, borderColor: c.background }]}>
                  <Text style={[styles.soonText, { color: c.textMuted }]}>Soon</Text>
                </View>
              )}
              {built && item.beta ? (
                <View style={[styles.soon, { backgroundColor: c.accent, borderColor: c.background }]}>
                  <Text style={[styles.soonText, { color: c.accentText }]}>Beta</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
              {item.name}
            </Text>
          </Pressable>
        );
      }}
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
