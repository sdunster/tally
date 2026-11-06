import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ContactListItem } from '@/contacts/ContactListItem';
import { useContactSearch } from '@/contacts/useContactSearch';
import { useDirectory } from '@/directory/DirectoryContext';
import { usePalette } from '@/theme/useTheme';

// Everyone at one unit, in name order: members whose primary unit it is and members who
// also belong to it. Searchable like Contacts.
export default function UnitMembers() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { units } = useDirectory();
  const unit = units?.find((u) => u.id === id);
  const [query, setQuery] = useState('');
  const { rows, loading, loadMore } = useContactSearch(query, { locationId: id });

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      renderScrollComponent={renderKeyboardAwareScrollView}
      keyboardShouldPersistTaps="handled"
      data={rows}
      keyExtractor={(item) => item.id}
      onEndReached={loadMore}
      onEndReachedThreshold={1.5}
      initialNumToRender={20}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <>
          <Stack.Screen options={{ title: unit ? `${unit.name} members` : 'Members' }} />
          <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
            <Ionicons name="search" size={18} color={c.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search name, role, skill or number"
              placeholderTextColor={c.textMuted}
              style={[styles.searchInput, { color: c.text }]}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
          </View>
        </>
      }
      ListEmptyComponent={
        loading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color={c.textMuted} />
          </View>
        ) : (
          <Text style={[styles.empty, { color: c.textMuted }]}>
            {query.trim() ? `No members match “${query.trim()}”.` : 'No members.'}
          </Text>
        )
      }
      renderItem={({ item }) => (
        // Show the unit only when it's someone else's primary unit.
        <ContactListItem contact={item} showUnit={item.locationId !== id} c={c} />
      )}
      ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: c.border }]} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 24 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 42,
  },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  emptyBox: { marginTop: 40, alignItems: 'center' },
});
