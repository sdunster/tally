import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { formatAgo } from '@/locate/format';
import { usePalette } from '@/theme/useTheme';

import { useOffline } from './OfflineContext';

// Says that a screen is showing what's saved on the phone, and from when. Nothing while the
// server is answering.
export function OfflineNotice({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  const { online, stale, status } = useOffline();
  if (!stale) return null;
  const at = status.lastSyncedAt;
  return (
    <View style={[styles.notice, { backgroundColor: c.surfaceAlt }, style]} accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={16} color={c.textMuted} />
      <Text style={[styles.text, { color: c.textMuted }]}>
        {online ? 'Can’t reach Tally' : 'You’re offline'}
        {at ? ` · saved ${formatSaved(at)}` : ''}
      </Text>
    </View>
  );
}

function formatSaved(at: number): string {
  const now = Date.now();
  if (now - at < 24 * 60 * 60 * 1000) return formatAgo(Math.floor(at / 1000), Math.floor(now / 1000));
  return new Date(at).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  text: { flex: 1, fontSize: 14 },
});
