import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { displayName } from '@/contacts/types';
import { useContactSearch } from '@/contacts/useContactSearch';
import { usePalette } from '@/theme/useTheme';

import type { OnCallPerson } from '../types';

// Search the contacts for a member to put in a role. Members of any unit can be
// chosen, so a neighbouring unit's member can cover a duty.
export function PersonPicker({
  visible,
  title,
  exclude,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  exclude: string[];
  onPick: (person: OnCallPerson) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const { rows, loading, loadMore } = useContactSearch(query);
  const searching = query.trim().length > 0;
  const shown = searching ? rows.filter((r) => !exclude.includes(r.id)) : [];

  const close = () => {
    setQuery('');
    onClose();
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
            placeholder="Search name, unit or number"
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel="Search members"
          />
        </View>
        <FlatList
          data={shown}
          keyExtractor={(r) => r.id}
          renderScrollComponent={renderKeyboardAwareScrollView}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onEndReached={loadMore}
          onEndReachedThreshold={1.5}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={c.textMuted} style={styles.spinner} />
            ) : (
              <Text style={[styles.empty, { color: c.textMuted }]}>
                {searching ? `No members match “${query.trim()}”.` : 'Search for the member to add.'}
              </Text>
            )
          }
          renderItem={({ item }) => {
            const name = displayName(item);
            return (
              <Pressable
                onPress={() => {
                  onPick({ id: item.id, firstName: item.preferredName || item.firstName, lastName: item.lastName });
                  close();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Choose ${name}`}
                style={({ pressed }) => [styles.row, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
              >
                <Avatar name={name} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={[styles.sub, { color: c.textMuted }]} numberOfLines={1}>
                    {[item.unit, item.memberNumber].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            );
          }}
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
  name: { fontSize: 16, fontWeight: '500' },
  sub: { fontSize: 13, marginTop: 1 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15, paddingHorizontal: 16 },
  spinner: { marginTop: 40 },
});
