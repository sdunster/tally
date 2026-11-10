import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/theme/colors';

import { cellSize, GRID_GAP } from '../layout';
import type { PendingUpload } from '../pending';

// The photos being added, above the stream: a placeholder for each while it goes up, and
// for each that failed, why, with Try again (when that could help) and Dismiss.
export function PendingUploads({
  uploads,
  width,
  columns,
  onRetry,
  onDismiss,
  c,
}: {
  uploads: PendingUpload[];
  width: number;
  columns: number;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  c: Palette;
}) {
  if (uploads.length === 0) return null;
  const busy = uploads.filter((u) => u.status !== 'failed');
  const failed = uploads.filter((u) => u.status === 'failed');
  const size = cellSize(width, columns);
  return (
    <View style={styles.wrap}>
      {busy.length > 0 ? (
        <>
          <Text style={[styles.heading, { color: c.text }]}>
            Adding {busy.length === 1 ? 'a photo' : `${busy.length} photos`}…
          </Text>
          <View style={styles.grid}>
            {busy.map((u) => (
              <View
                key={u.id}
                style={[styles.cell, { width: size, height: size, backgroundColor: c.surfaceAlt }]}
                accessibilityLabel={statusLabel(u)}
              >
                <Image source={{ uri: u.picked.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.scrim}>
                  <Text style={styles.scrimText}>{statusText(u)}</Text>
                  {u.status === 'uploading' ? (
                    <View style={styles.bar}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${Math.round(u.progress * 100)}%`, backgroundColor: c.accent },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}
      {failed.map((u) => (
        <View key={u.id} style={[styles.failed, { backgroundColor: c.surface }]}>
          <Image source={{ uri: u.picked.uri }} style={styles.failedThumb} contentFit="cover" />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.failedText, { color: c.danger }]}>{u.error}</Text>
            <View style={styles.actions}>
              {u.retryable ? (
                <Pressable onPress={() => onRetry(u.id)} accessibilityRole="button" hitSlop={8}>
                  <Text style={[styles.action, { color: c.accent }]}>Try again</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => onDismiss(u.id)} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.action, { color: c.textMuted }]}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
          <Ionicons name="alert-circle" size={20} color={c.danger} />
        </View>
      ))}
    </View>
  );
}

function statusText(u: PendingUpload): string {
  switch (u.status) {
    case 'queued':
      return 'Waiting';
    case 'uploading':
      return `${Math.round(u.progress * 100)}%`;
    default:
      return 'Saving';
  }
}

function statusLabel(u: PendingUpload): string {
  return `Photo being added: ${statusText(u)}`;
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginBottom: 12, paddingHorizontal: 0 },
  heading: { fontSize: 15, fontWeight: '600', paddingHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  cell: { overflow: 'hidden', justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(0,0,0,0.45)', padding: 4, gap: 3 },
  scrimText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  bar: { height: 3, backgroundColor: 'rgba(255,255,255,0.35)', borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 3 },
  failed: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, marginHorizontal: 16 },
  failedThumb: { width: 48, height: 48, borderRadius: 6 },
  failedText: { fontSize: 14 },
  actions: { flexDirection: 'row', gap: 20 },
  action: { fontSize: 15, fontWeight: '600' },
});
