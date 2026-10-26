import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { renderKeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { categoryLabel, matchesQuery, recentCategories, sectionsFor, selectableCategories } from '@/signin/categories';
import { CategoryIcon } from '@/signin/components/CategoryIcon';
import { useSignInContext } from '@/signin/SignInContext';
import type { QuickPick, SignInCategory } from '@/signin/types';
import { usePalette } from '@/theme/useTheme';

const RECENT = 'Recent';

type Section = { title: string | null; data: SignInCategory[]; recent?: boolean };

// Step 1 of signing out: what were you doing? Also opened from the confirm screen
// (`change=1`) to pick a different category.
export default function SignOutCategory() {
  const c = usePalette();
  const { change } = useLocalSearchParams<{ change?: string }>();
  const { api, locationId, draft, setDraft, loadCategories } = useSignInContext();
  const [all, setAll] = useState<SignInCategory[] | null>(null);
  const [quickPick, setQuickPick] = useState<QuickPick | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    loadCategories().then(
      (list) => !cancelled && setAll(list),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'Couldn’t load categories'),
    );
    // Only asked for here: it costs the server some reads. The picker works without it.
    api.quickPick(locationId ?? null).then(
      (q) => !cancelled && setQuickPick(q),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [api, locationId, loadCategories, attempt]);

  const { categories, flat } = useMemo(() => selectableCategories(all ?? []), [all]);
  const sections = useMemo(() => {
    const out: Section[] = [];
    const recent = recentCategories(quickPick, categories).filter((cat) => matchesQuery(cat, query));
    if (recent.length > 0) out.push({ title: RECENT, data: recent, recent: true });
    out.push(
      ...sectionsFor(
        categories.filter((cat) => matchesQuery(cat, query)),
        flat,
      ),
    );
    return out;
  }, [categories, flat, quickPick, query]);

  if (!draft) return null;

  const pick = (category: SignInCategory) => {
    setDraft({ ...draft, category });
    if (change) router.back();
    else router.push('/signout-confirm');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[styles.search, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name="search" size={18} color={c.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search categories"
          style={[styles.searchInput, { color: c.text }]}
        />
      </View>
      {all === null ? (
        error ? (
          <View style={styles.center}>
            <Text style={{ color: c.danger, textAlign: 'center' }}>{error}</Text>
            <Pressable
              onPress={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={c.accent} style={{ marginTop: 32 }} />
        )
      ) : (
        <SectionList
          sections={sections}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          renderScrollComponent={renderKeyboardAwareScrollView}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          stickySectionHeadersEnabled={false}
          keyExtractor={(item, index) => `${item.id}:${index}`}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: c.textMuted }]}>
              {query ? 'No categories match your search.' : 'There are no categories to choose from.'}
            </Text>
          }
          renderSectionHeader={({ section }) =>
            section.title ? (
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>{section.title.toUpperCase()}</Text>
            ) : null
          }
          renderItem={({ item, index, section }) => {
            const first = index === 0;
            const last = index === section.data.length - 1;
            return (
              <Pressable
                onPress={() => pick(item)}
                accessibilityRole="button"
                accessibilityLabel={categoryLabel(item)}
                style={({ pressed }) => [
                  styles.item,
                  { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 },
                  first && styles.firstItem,
                  last && styles.lastItem,
                  !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                {flat ? null : <CategoryIcon name={item.icon} />}
                <Text style={[styles.itemText, { color: c.text }]} numberOfLines={2}>
                  {categoryLabel(item)}
                </Text>
                {draft.category?.id === item.id ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
              </Pressable>
            );
          }}
          renderSectionFooter={() => <View style={{ height: 8 }} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  content: { padding: 16, paddingBottom: 48 },
  center: { alignItems: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15, marginTop: 32 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginTop: 12, marginBottom: 6, marginHorizontal: 12 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 52,
  },
  firstItem: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  lastItem: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  itemText: { flex: 1, fontSize: 16 },
});
