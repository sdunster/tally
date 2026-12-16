import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { formatBytes } from '@/documents/format';
import { showError } from '@/tasks/confirm';
import { usePalette } from '@/theme/useTheme';

import { downloadsState, kindText } from './format';
import { useOffline } from './OfflineContext';

// Profile's settings for keeping photos and PDFs on the phone, with how much there is to
// download before it's turned on.
export function OfflineFiles() {
  const c = usePalette();
  const { files, online } = useOffline();
  const { settings, totals, change, removeAll } = files;
  if (!totals) return null;

  const set = (changes: Partial<typeof settings>) => {
    change(changes).catch((e: unknown) => showError('Couldn’t save that', e));
  };
  const confirmRemove = () =>
    Alert.alert(
      'Remove downloaded files?',
      'This deletes them from this phone and turns off downloading. They stay in Tally.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void removeAll().catch((e: unknown) => showError('Couldn’t remove the files', e)),
        },
      ],
    );

  const rows = [
    {
      label: 'Download PDFs',
      detail: kindText(totals.pdf, settings.pdfs, 'PDF'),
      value: settings.pdfs,
      onChange: (pdfs: boolean) => set({ pdfs }),
    },
    {
      label: 'Download Photos',
      detail: kindText(totals.photo, settings.photos, 'photo'),
      value: settings.photos,
      onChange: (photos: boolean) => set({ photos }),
    },
    {
      label: 'Only on Wi-Fi',
      detail: null,
      value: settings.wifiOnly,
      onChange: (wifiOnly: boolean) => set({ wifiOnly }),
    },
  ];
  const state = downloadsState(files, online);

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: c.textMuted }]}>PHOTOS AND PDFS OFFLINE</Text>
      <View style={[styles.group, { backgroundColor: c.surface }]}>
        {rows.map((row, i) => (
          <View
            key={row.label}
            style={[
              styles.row,
              (i < rows.length - 1 || totals.usedBytes > 0) && styles.separated,
              { borderColor: c.border },
            ]}
          >
            <View style={styles.text}>
              <Text style={[styles.label, { color: c.text }]}>{row.label}</Text>
              {row.detail ? <Text style={[styles.detail, { color: c.textMuted }]}>{row.detail}</Text> : null}
            </View>
            <Switch
              value={row.value}
              onValueChange={row.onChange}
              trackColor={{ true: c.accent }}
              accessibilityLabel={row.label}
              accessibilityHint={row.detail ?? undefined}
            />
          </View>
        ))}
        {totals.usedBytes > 0 ? (
          <Pressable
            onPress={confirmRemove}
            accessibilityRole="button"
            accessibilityLabel={`Remove Downloaded Files, ${formatBytes(totals.usedBytes)}`}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[styles.label, styles.text, { color: c.danger }]}>Remove Downloaded Files</Text>
            <Text style={[styles.label, { color: c.textMuted }]}>{formatBytes(totals.usedBytes)}</Text>
          </Pressable>
        ) : null}
      </View>
      {state ? (
        <Text style={[styles.footnote, { color: c.textMuted }]} accessibilityLiveRegion="polite">
          {state}
        </Text>
      ) : null}
      <Text style={[styles.footnote, { color: c.textMuted }]}>
        Keeps your units’ PDFs, and the photos on equipment and map pins, on this phone to open without a connection.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  sectionTitle: { fontSize: 13, paddingHorizontal: 16 },
  group: { borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  separated: { borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, gap: 2 },
  label: { fontSize: 16 },
  detail: { fontSize: 14 },
  footnote: { fontSize: 13, paddingHorizontal: 16 },
});
