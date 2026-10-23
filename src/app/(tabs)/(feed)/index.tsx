import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { feed, feedKindStyle, formatAgo, UNIT_NAME, type FeedItem } from '@/mocks/feed';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

function greeting(date: Date) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function WelcomeCard({ c }: { c: Palette }) {
  const { user } = useAuth();
  const now = new Date();
  const date = now.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  const actions = feed.filter((f) => f.tag === 'Action needed').length;

  return (
    <View style={[styles.welcome, { backgroundColor: c.accent }]}>
      <Text style={styles.welcomeEyebrow}>
        {greeting(now)} · {date}
      </Text>
      <Text style={styles.welcomeTitle}>Welcome, {user?.givenName ?? user?.name ?? 'there'}</Text>
      <Text style={styles.welcomeBody}>
        Here’s what’s happening at {UNIT_NAME}
        {actions
          ? `. You have ${actions} item${actions > 1 ? 's' : ''} that need${actions > 1 ? '' : 's'} attention.`
          : '.'}
      </Text>
    </View>
  );
}

function FeedRow({ item, c }: { item: FeedItem; c: Palette }) {
  const kind = feedKindStyle[item.kind];
  const color = c[kind.color];
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={[styles.iconWrap, { backgroundColor: color + '22' }]}>
        <Ionicons name={kind.icon} size={20} color={color} />
      </View>
      <View style={styles.cardBody}>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: c.textMuted }]}>
            {kind.label} · {formatAgo(item.minutesAgo)}
          </Text>
          {item.tag ? (
            <View style={[styles.tag, { backgroundColor: color + '22' }]}>
              <Text style={[styles.tagText, { color }]}>{item.tag}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.cardTitle, { color: c.text }]}>{item.title}</Text>
        <Text style={[styles.cardText, { color: c.textMuted }]}>{item.body}</Text>
      </View>
    </View>
  );
}

export default function Feed() {
  const c = usePalette();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 800);
  }, []);

  return (
    <FlatList
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.list}
      contentInsetAdjustmentBehavior="automatic"
      data={feed}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={<WelcomeCard c={c} />}
      renderItem={({ item }) => <FeedRow item={item} c={c} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  welcome: { borderRadius: 16, padding: 18, marginBottom: 4, gap: 6 },
  welcomeEyebrow: { color: '#FFFFFFCC', fontSize: 13, fontWeight: '500' },
  welcomeTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '700' },
  welcomeBody: { color: '#FFFFFFE6', fontSize: 15, lineHeight: 20 },
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  meta: { fontSize: 12, flexShrink: 1 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  tagText: { fontSize: 11, fontWeight: '600' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardText: { fontSize: 14, lineHeight: 19 },
});
