import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import type { OnCallPerson } from '@/oncall/types';
import { usePalette } from '@/theme/useTheme';

import { useUnitMembers } from './hooks';
import { memberPerson, searchMembers } from './logic';

// Choose one of a unit's members, for a task, on-call role, reservation or agenda topic.
// The list comes from the server each time the picker opens, rather than the local
// contacts: saving the choice needs the server anyway, and the server knows who is in
// the unit now. `locationId` is the unit the thing being edited belongs to.
export function PersonPicker({
  visible,
  title,
  locationId,
  exclude,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  locationId: string | null;
  exclude: string[];
  onPick: (person: OnCallPerson) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const { members, loading, error, retry } = useUnitMembers(locationId, visible);
  const shown = members ? searchMembers(members, query, exclude) : [];

  const close = () => {
    setQuery('');
    onClose();
  };

  const empty = () => {
    if (!locationId) return <Text style={[styles.empty, { color: c.textMuted }]}>Choose a unit first.</Text>;
    if (error && !members) {
      return (
        <View style={styles.errorBox}>
          <Text style={[styles.empty, { color: c.textMuted, marginTop: 0 }]}>
            Couldn’t load the unit’s members. Check your connection.
          </Text>
          <Pressable onPress={retry} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 16 }}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    if (!members || loading) return <ActivityIndicator color={c.textMuted} style={styles.spinner} />;
    return (
      <Text style={[styles.empty, { color: c.textMuted }]}>
        {query.trim() ? `No members match “${query.trim()}”.` : 'There’s no one else in this unit to add.'}
      </Text>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.bar}>
          <Text style={[styles.title, { color: c.text }]}>{title}</Text>
          <Pressable onPress={close} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: c.accent, fontSize: 17 }}>Cancel</Text>
          </Pressable>
        </View>
        <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
          <Ionicons name="search" size={18} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search members"
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel="Search members"
          />
          {loading && members ? <ActivityIndicator size="small" color={c.textMuted} /> : null}
        </View>
        <FlatList
          data={shown}
          keyExtractor={(m) => m.personId}
          renderScrollComponent={renderKeyboardAwareScrollView}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={empty()}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onPick(memberPerson(item));
                close();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Choose ${item.name}`}
              style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
            >
              <Avatar name={item.name} size={36} />
              <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                {item.name}
              </Text>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 17, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  name: { flex: 1, fontSize: 16, fontWeight: '500' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15, paddingHorizontal: 16 },
  errorBox: { alignItems: 'center', gap: 12, marginTop: 40, paddingHorizontal: 16 },
  spinner: { marginTop: 40 },
});
