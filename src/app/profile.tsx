import Constants from 'expo-constants';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Avatar } from '@/components/Avatar';
import { usePalette } from '@/theme/useTheme';

export default function Profile() {
  const c = usePalette();
  const { user, logout } = useAuth();

  const confirmLogout = () => {
    if (Platform.OS === 'web') {
      logout();
      return;
    }
    Alert.alert('Log out of Tally?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.header}>
        <Avatar name={user?.name ?? '?'} size={84} />
        <Text style={[styles.name, { color: c.text }]}>{user?.name}</Text>
        {user?.email ? <Text style={[styles.email, { color: c.textMuted }]}>{user.email}</Text> : null}
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { color: c.text }]}>Name</Text>
          <Text style={[styles.rowValue, { color: c.textMuted }]}>{user?.name}</Text>
        </View>
      </View>

      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <Pressable
          onPress={confirmLogout}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.rowLabel, { color: c.danger }]}>Log out</Text>
        </Pressable>
      </View>

      <Text style={[styles.version, { color: c.textMuted }]}>
        Tally {Constants.expoConfig?.version ?? ''}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 20 },
  header: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  name: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  email: { fontSize: 15 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { fontSize: 16 },
  rowValue: { fontSize: 16 },
  version: { textAlign: 'center', fontSize: 13 },
});
