import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cameraFor, DEFAULT_CAMERA, directionsUrl, layerColor, type Camera } from '@/map/geo';
import { MapCanvas, type MapCanvasHandle } from '@/map/MapCanvas';
import { useMapContext } from '@/map/MapContext';
import { pinTypeInfo, type MapPin } from '@/map/types';
import { useMapPins } from '@/map/useMapPins';
import { useUserLocation } from '@/map/userLocation';
import { confirm, showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { usePalette } from '@/theme/useTheme';

// On iOS the map runs under the translucent tab bar (49 points above the home
// indicator), so the cards float above it.
const IOS_TAB_BAR_HEIGHT = 49;

// The tapped pin: what it is, and ways to get there, change it or remove it.
function PinCard({ pin, c, onClose }: { pin: MapPin; c: Palette; onClose: () => void }) {
  const { api, changed } = useMapContext();
  const type = pinTypeInfo(pin.type);
  const meta = [type?.label, pin.layer?.name].filter(Boolean).join('  ·  ');

  const remove = () =>
    confirm(
      `Delete “${pin.title}”?`,
      'It will be removed from the map for everyone at the unit.',
      'Delete',
      async () => {
        try {
          await api.deleteMapPin(pin.id);
          onClose();
          changed();
        } catch (e) {
          showError('Couldn’t delete the pin', e);
        }
      },
      true,
    );

  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.cardHeader}>
        {type ? <Ionicons name={type.icon} size={22} color={c.accent} style={styles.cardIcon} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
            {pin.title}
          </Text>
          {meta ? <Text style={[styles.cardMeta, { color: c.textMuted }]}>{meta}</Text> : null}
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
          <Ionicons name="close-circle" size={26} color={c.textMuted} />
        </Pressable>
      </View>
      {pin.address ? (
        <View style={styles.cardRow}>
          <Ionicons name="location-outline" size={16} color={c.textMuted} />
          <Text style={[styles.cardText, { color: c.text }]}>{pin.address}</Text>
        </View>
      ) : null}
      {pin.note ? (
        <ScrollView style={styles.cardNote}>
          <Text style={[styles.cardText, { color: c.text }]}>{pin.note}</Text>
        </ScrollView>
      ) : null}
      <View style={styles.cardActions}>
        <Pressable
          onPress={() => router.push({ pathname: '/map-pin', params: { id: pin.id } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.accent, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="create-outline" size={18} color={c.accentText} />
          <Text style={[styles.actionText, { color: c.accentText }]}>Edit</Text>
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL(directionsUrl(pin)).catch((e) => showError('Couldn’t open directions', e))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="navigate-outline" size={18} color={c.text} />
          <Text style={[styles.actionText, { color: c.text }]}>Directions</Text>
        </Pressable>
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${pin.title}`}
          style={({ pressed }) => [styles.iconAction, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="trash-outline" size={18} color={c.danger} />
        </Pressable>
      </View>
    </View>
  );
}

export default function UnitMap() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { location, layer, layers, locations, error: contextError, reload } = useMapContext();
  const { pins, key, error, refresh } = useMapPins();
  const showsUserLocation = useUserLocation();
  const map = useRef<MapCanvasHandle>(null);
  const camera = useRef<Camera>(DEFAULT_CAMERA);
  const fitted = useRef<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = pins?.find((p) => p.id === selectedId) ?? null;

  // Frame the pins whenever a different unit or layer has loaded.
  useEffect(() => {
    if (!pins || fitted.current === key) return;
    fitted.current = key;
    setSelectedId(null);
    if (pins.length > 0) map.current?.setCamera(cameraFor(pins));
  }, [pins, key]);

  const layerIds = layers.map((l) => l.id);
  const markers = (pins ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    latitude: p.latitude,
    longitude: p.longitude,
    color: layerColor(layerIds, p.layer?.id ?? null, c.accent),
    icon: pinTypeInfo(p.type)?.icon,
  }));

  // A new pin starts where the map is looking; it can be moved on the next screen.
  const add = () => {
    const { latitude, longitude } = camera.current;
    router.push({ pathname: '/map-pin', params: { latitude: String(latitude), longitude: String(longitude) } });
  };

  const header = (
    <Stack.Screen
      options={{
        title: 'Map',
        headerRight: () =>
          location ? (
            <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Add a pin" hitSlop={8}>
              <Ionicons name="add" size={28} color={c.accent} />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (!location) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {header}
        {contextError ? (
          <>
            <Text style={[styles.message, { color: c.textMuted }]}>{contextError}</Text>
            <Pressable onPress={reload} accessibilityRole="button" hitSlop={8}>
              <Text style={{ color: c.accent, fontWeight: '600', fontSize: 16 }}>Try again</Text>
            </Pressable>
          </>
        ) : locations && locations.length === 0 ? (
          <Text style={[styles.message, { color: c.textMuted }]}>You don’t have access to any units in SESLogin.</Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </View>
    );
  }

  const status =
    pins === null && !error ? (
      <ActivityIndicator color={c.accent} />
    ) : error ? (
      <Pressable onPress={refresh} accessibilityRole="button">
        <Text style={[styles.message, { color: c.danger }]}>{error} Tap to try again.</Text>
      </Pressable>
    ) : pins?.length === 0 ? (
      <Text style={[styles.message, { color: c.textMuted }]}>
        {layer ? 'No pins on this layer yet.' : 'No pins yet.'} Add one with +.
      </Text>
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {header}
      <MapCanvas
        ref={map}
        style={StyleSheet.absoluteFill}
        initialCamera={DEFAULT_CAMERA}
        markers={markers}
        onMarkerPress={setSelectedId}
        onMapPress={() => setSelectedId(null)}
        onCameraMove={(next) => {
          camera.current = next;
        }}
        showsUserLocation={showsUserLocation}
      />
      <Pressable
        onPress={() => router.push('/map-select')}
        accessibilityRole="button"
        accessibilityLabel={`Showing ${layer?.name ?? 'all pins'} at ${location.name}. Change`}
        style={({ pressed }) => [styles.picker, { backgroundColor: c.surface, opacity: pressed ? 0.8 : 1 }]}
      >
        <Ionicons name="people" size={18} color={c.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.pickerTitle, { color: c.text }]} numberOfLines={1}>
            {location.name}
          </Text>
          <Text style={[styles.pickerSub, { color: c.textMuted }]} numberOfLines={1}>
            {layer ? layer.name : 'All pins'}
            {pins ? `  ·  ${pins.length} ${pins.length === 1 ? 'pin' : 'pins'}` : ''}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={c.textMuted} />
      </Pressable>
      <View
        style={[
          styles.bottom,
          { paddingBottom: (Platform.OS === 'ios' ? insets.bottom + IOS_TAB_BAR_HEIGHT : 0) + 12 },
        ]}
        pointerEvents="box-none"
      >
        {selected ? (
          <PinCard pin={selected} c={c} onClose={() => setSelectedId(null)} />
        ) : status ? (
          <View style={[styles.status, { backgroundColor: c.surface }]}>{status}</View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  message: { textAlign: 'center', fontSize: 15 },
  picker: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pickerTitle: { fontSize: 16, fontWeight: '600' },
  pickerSub: { fontSize: 13 },
  bottom: { position: 'absolute', left: 12, right: 12, bottom: 0 },
  status: { padding: 14, borderRadius: 12, alignItems: 'center' },
  card: {
    borderRadius: 14,
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardIcon: { marginTop: 1 },
  cardTitle: { fontSize: 18, fontWeight: '600' },
  cardMeta: { fontSize: 13, marginTop: 2 },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  cardText: { fontSize: 15, lineHeight: 20, flexShrink: 1 },
  cardNote: { maxHeight: 120 },
  cardActions: { flexDirection: 'row', gap: 8 },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actionText: { fontSize: 15, fontWeight: '600' },
  iconAction: { paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10 },
});
