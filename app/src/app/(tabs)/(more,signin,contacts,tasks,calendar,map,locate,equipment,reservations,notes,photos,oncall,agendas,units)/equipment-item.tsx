import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PhotoGallery } from '@/attachments';
import { LinkedDocumentsList } from '@/linkeddocuments';
import { LinkedNotesList } from '@/linkednotes';
import { useEquipmentContext } from '@/equipment/EquipmentContext';
import { StatusBadge, statusColor } from '@/equipment/StatusBadge';
import { statusLabel, typeInfo, type EquipmentLogEntry, type EquipmentWithLog } from '@/equipment/types';
import { formatLogTime, formatWhen } from '@/equipment/time';
import { SopNoteBanner } from '@/sopnotes';
import type { Palette } from '@/theme/colors';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';
import { HistoryLink } from '@/history';
import { StowedSections } from '@/stowage/StowedSections';

function LogRow({ entry, last, c }: { entry: EquipmentLogEntry; last: boolean; c: Palette }) {
  const check = entry.kind === 'CHECK';
  const title = check
    ? `Checked · ${statusLabel(entry.status)}`
    : entry.previousStatus
      ? `${statusLabel(entry.previousStatus)} → ${statusLabel(entry.status)}`
      : `Added · ${statusLabel(entry.status)}`;
  const color = check ? c.textMuted : statusColor(entry.status, c);
  return (
    <View style={[styles.logRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
      <Ionicons name={check ? 'checkmark-done' : 'swap-vertical'} size={18} color={color} style={styles.logIcon} />
      <View style={styles.logBody}>
        <Text style={[styles.logTitle, { color: c.text }]}>{title}</Text>
        {entry.comment ? <Text style={[styles.logComment, { color: c.text }]}>{entry.comment}</Text> : null}
        <Text style={[styles.logMeta, { color: c.textMuted }]}>
          {[entry.createdBy, formatLogTime(entry.createdAt)].filter(Boolean).join('  ·  ')}
        </Text>
      </View>
    </View>
  );
}

// One piece of equipment: its status, details, photos, linked notes and log, with buttons to change its
// status or log a check.
export default function EquipmentItem() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, version } = useEquipmentContext();
  const { online } = useOffline();
  const [item, setItem] = useState<EquipmentWithLog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api.get(id).then(
        (found) => {
          if (found) {
            setItem(found);
            setError(null);
          } else {
            setError('This equipment has been deleted.');
          }
        },
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the equipment'),
      ),
    [api, id],
  );

  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const screen = (
    <Stack.Screen
      options={{
        title: item?.name ?? 'Equipment',
        headerRight: () =>
          item && online ? (
            <Pressable
              onPress={() => router.push({ pathname: '/equipment-edit', params: { id: item.id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={{ color: c.accent, fontSize: 17 }}>Edit</Text>
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!item) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {screen}
        {error ? (
          <>
            <Text style={[styles.empty, { color: c.textMuted }]}>{error}</Text>
            <Pressable onPress={load} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const type = typeInfo(item.type);
  const details = [
    // Without its log (see below), whether the status ever changed isn't known.
    `${!item.log.length || item.log.some((e) => e.previousStatus) ? 'Since' : 'Added'} ${formatWhen(item.statusChangedAt)}`,
    item.lastCheckedAt ? `last checked ${formatWhen(item.lastCheckedAt)}` : 'not checked yet',
  ];

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {screen}
      <OfflineNotice />
      <View style={[styles.card, styles.summary, { backgroundColor: c.surface }]}>
        <View style={styles.typeRow}>
          <Ionicons name={type.icon} size={18} color={c.textMuted} />
          <Text style={[styles.type, { color: c.textMuted }]}>{type.label}</Text>
        </View>
        <StatusBadge status={item.status} c={c} large />
        <Text style={[styles.details, { color: c.textMuted }]}>{details.join(', ')}</Text>
        {item.description ? <Text style={[styles.description, { color: c.text }]}>{item.description}</Text> : null}
        {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      </View>

      {item.status === 'BORROWED' ? <SopNoteBanner locationId={item.locationId} place="EQUIPMENT_BORROWING" /> : null}

      {online ? (
        <View style={styles.actions}>
          <Pressable
            onPress={() => router.push({ pathname: '/equipment-log', params: { id: item.id, mode: 'status' } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, { backgroundColor: c.accent, opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="swap-vertical" size={18} color={c.accentText} />
            <Text style={[styles.actionText, { color: c.accentText }]}>Change status</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: '/equipment-log', params: { id: item.id, mode: 'check' } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, { backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="checkmark-done" size={18} color={c.accent} />
            <Text style={[styles.actionText, { color: c.accent }]}>I’ve checked it</Text>
          </Pressable>
        </View>
      ) : null}

      <StowedSections equipment={item} c={c} />

      {item.photos.length > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>PHOTOS</Text>
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            <PhotoGallery assets={item.photos} c={c} />
          </View>
        </View>
      ) : null}

      <LinkedNotesList noteIds={item.noteIds} notes={item.notes} locationId={item.locationId} c={c} />
      <LinkedDocumentsList
        documentIds={item.documentIds}
        documents={item.documents}
        locationId={item.locationId}
        c={c}
      />

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: c.textMuted }]}>LOG</Text>
        <View style={[styles.card, { backgroundColor: c.surface }]}>
          {/* Only equipment from the offline copy has no log: adding it is the first entry. */}
          {item.log.length === 0 ? (
            <Text style={[styles.noLog, { color: c.textMuted }]}>The log needs a connection.</Text>
          ) : null}
          {item.log.map((entry, i) => (
            <LogRow key={entry.id} entry={entry} last={i === item.log.length - 1} c={c} />
          ))}
        </View>
      </View>

      <HistoryLink entityType="equipment" id={item.id} title={item.name} c={c} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { textAlign: 'center', fontSize: 15 },
  card: { borderRadius: 12, overflow: 'hidden' },
  summary: { padding: 14, gap: 10 },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  type: { fontSize: 14, fontWeight: '500' },
  details: { fontSize: 13 },
  description: { fontSize: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  actionText: { fontSize: 15, fontWeight: '600' },
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '500', marginLeft: 12 },
  noLog: { fontSize: 15, paddingHorizontal: 14, paddingVertical: 12 },
  logRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  logIcon: { marginTop: 1 },
  logBody: { flex: 1, gap: 3 },
  logTitle: { fontSize: 15, fontWeight: '600' },
  logComment: { fontSize: 15, lineHeight: 20 },
  logMeta: { fontSize: 12 },
});
