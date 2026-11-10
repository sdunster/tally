import { Ionicons } from '@expo/vector-icons';
import { useImperativeHandle, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/useTheme';

import { formatPosition } from './geo';
import type { MapCanvasHandle, MapCanvasProps } from './MapCanvas.types';

export type { MapCanvasHandle, MapCanvasProps, MapCircle, MapMarker } from './MapCanvas.types';

// react-native-maps has no web view, so the web preview lists the pins instead, and a tap on
// "the map" uses the starting position.
export function MapCanvas({
  ref,
  style,
  initialCamera,
  markers,
  onMarkerPress,
  onMapPress,
}: MapCanvasProps & { ref?: Ref<MapCanvasHandle> }) {
  const c = usePalette();
  useImperativeHandle(ref, () => ({ setCamera: () => {} }));
  return (
    <View style={[style, { backgroundColor: c.surfaceAlt }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.note, { color: c.textMuted }]}>
          The map itself only shows in the iOS and Android apps.
        </Text>
        {onMapPress ? (
          <Pressable onPress={() => onMapPress(initialCamera)} accessibilityRole="button">
            <Text style={{ color: c.accent, fontWeight: '600' }}>Tap the map at {formatPosition(initialCamera)}</Text>
          </Pressable>
        ) : null}
        {markers.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => onMarkerPress?.(m.id)}
            accessibilityRole="button"
            style={[styles.marker, { backgroundColor: c.surface }]}
          >
            <Ionicons name={m.icon ?? (m.label ? 'person' : 'location')} size={18} color={m.color} />
            <Text style={{ color: c.text, flex: 1 }} numberOfLines={1}>
              {m.title}
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 12 }}>{formatPosition(m)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingTop: 72, gap: 8 },
  note: { fontSize: 13 },
  marker: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10 },
});
