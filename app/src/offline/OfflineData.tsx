import { Ionicons } from '@expo/vector-icons';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { savedText, scopeState, summary, type Summary } from './format';
import { useOffline } from './OfflineContext';
import { countRecords, type SavedCounts } from './store';

const ICONS: Record<Exclude<Summary['tone'], 'busy'>, keyof typeof Ionicons.glyphMap> = {
  ok: 'checkmark-circle',
  offline: 'cloud-offline-outline',
  problem: 'alert-circle',
  empty: 'cloud-download-outline',
};

// The time, kept to half a minute, so "3 min ago" stays true.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function useSavedCounts(): SavedCounts {
  const db = useSQLiteContext();
  const { version } = useOffline();
  const [counts, setCounts] = useState<SavedCounts>({});
  useEffect(() => {
    let cancelled = false;
    countRecords(db).then(
      (found) => {
        if (!cancelled) setCounts(found);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [db, version]);
  return counts;
}

// Profile's account of the offline copy: how it is as a whole, then each unit's, with what
// is saved of it and when.
export function OfflineData() {
  const c = usePalette();
  const { status, online, syncNow } = useOffline();
  const counts = useSavedCounts();
  // A sync can finish after the last tick.
  const now = Math.max(useNow(), status.lastSyncedAt ?? 0);
  const { tone, title, detail } = summary(status, online, now);
  const disabled = status.syncing || !online;
  const failed = online && !status.syncing ? status.error : null;

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>OFFLINE DATA</Text>
      <View style={[styles.group, { backgroundColor: c.surface }]}>
        <View
          style={[styles.row, styles.separated, { borderColor: c.border }]}
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${title}. ${detail}`}
        >
          <View style={styles.icon}>
            {tone === 'busy' ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <Ionicons
                name={ICONS[tone]}
                size={24}
                color={tone === 'problem' ? c.danger : tone === 'ok' ? c.success : c.textMuted}
              />
            )}
          </View>
          <View style={styles.text}>
            <Text style={[styles.title, { color: c.text }]}>{title}</Text>
            <Text style={[styles.detail, { color: c.textMuted }]}>{detail}</Text>
          </View>
        </View>
        {status.scopes.map((scope) => {
          const saved = savedText(counts[scope.scope]);
          const broken = !status.syncing && status.failed.includes(scope.scope);
          return (
            <View key={scope.scope} style={[styles.unit, styles.separated, { borderColor: c.border }]} accessible>
              <View style={styles.unitHead}>
                <Text style={[styles.label, { color: c.text }]}>{scope.name}</Text>
                <Text style={[styles.detail, { color: broken ? c.danger : c.textMuted }]}>
                  {scopeState(scope, status, now)}
                </Text>
              </View>
              {saved ? <Text style={[styles.detail, { color: c.textMuted }]}>{saved}</Text> : null}
            </View>
          );
        })}
        <Pressable
          onPress={() => void syncNow()}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled, busy: status.syncing }}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.label, { color: disabled ? c.textMuted : c.accent }]}>Update Now</Text>
        </Pressable>
      </View>
      {failed ? <Text style={[styles.footnote, { color: c.danger }]}>{failed}</Text> : null}
      <Text style={[styles.footnote, { color: c.textMuted }]}>
        Saved on this phone to read without a connection. It updates by itself while you use Tally.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  separated: { borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 26, alignItems: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  unit: { paddingHorizontal: 16, paddingVertical: 12, gap: 3 },
  unitHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  label: { fontSize: 16, flexShrink: 1 },
  detail: { fontSize: 14 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
});
