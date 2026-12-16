import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoGallery } from '@/attachments';
import { dialable } from '@/components/ContactActions';
import { useDirectory } from '@/directory/DirectoryContext';
import { formatAddress } from '@/directory/format';
import type { DirectoryUnit } from '@/directory/types';
import { ShareDetails } from '@/locate/components/ShareDetails';
import { initials } from '@/locate/format';
import { LOCATE_COLOR, type LocationShare } from '@/locate/types';
import { useLocationShares } from '@/locate/useLocationShares';
import { cameraFor, DEFAULT_CAMERA, directionsUrl, layerColor, type Camera, type LatLng } from '@/map/geo';
import { MapCanvas, type MapCanvasHandle, type MapMarker } from '@/map/MapCanvas';
import { useMapContext } from '@/map/MapContext';
import { pinTypeInfo, type MapPin } from '@/map/types';
import { useMapPins } from '@/map/useMapPins';
import { userPosition, useUserLocation } from '@/map/userLocation';
import { showError } from '@/tasks/confirm';
import type { Palette } from '@/theme/colors';
import { SopNoteBanner } from '@/sopnotes';
import { useOffline } from '@/offline/OfflineContext';
import { OfflineNotice } from '@/offline/OfflineNotice';
import { usePalette } from '@/theme/useTheme';

// On iOS the map runs under the translucent tab bar (49 points above the home
// indicator), so the cards float above it.
const IOS_TAB_BAR_HEIGHT = 49;

// From iOS 26 the header is see-through and the map runs under it too, so the unit picker
// sits below it. Elsewhere the screen already starts below the header.
const HEADER_OVER_MAP = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

// The tapped pin: what it is, its photos, and ways to get there or change it. It's deleted
// from Edit.
function PinCard({ pin, c, onClose }: { pin: MapPin; c: Palette; onClose: () => void }) {
  const { online } = useOffline();
  const type = pinTypeInfo(pin.type);
  const meta = [type?.label, pin.layer?.name].filter(Boolean).join('  ·  ');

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
      {pin.photos.length > 0 ? <PhotoGallery assets={pin.photos} c={c} size={64} inset={false} /> : null}
      <View style={styles.cardActions}>
        {online ? (
          <Pressable
            onPress={() => router.push({ pathname: '/map-pin', params: { id: pin.id } })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, { backgroundColor: c.accent, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="create-outline" size={18} color={c.accentText} />
            <Text style={[styles.actionText, { color: c.accentText }]}>Edit</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => Linking.openURL(directionsUrl(pin)).catch((e) => showError('Couldn’t open directions', e))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="navigate-outline" size={18} color={c.text} />
          <Text style={[styles.actionText, { color: c.text }]}>Directions</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Shares are drawn with the pins; their marker IDs are kept apart from pin IDs.
const SHARE_PREFIX = 'share:';

// A tapped share: who it is, and its details (accuracy, when it updated, how often and
// until when).
function ShareCard({ share, c, onClose }: { share: LocationShare; c: Palette; onClose: () => void }) {
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.cardHeader}>
        <Ionicons name="navigate-circle" size={24} color={share.active ? LOCATE_COLOR : c.textMuted} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
            {share.name}
            {share.isMine ? ' (you)' : ''}
          </Text>
          <Text style={[styles.cardMeta, { color: c.textMuted }]}>Sharing their location</Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
          <Ionicons name="close-circle" size={26} color={c.textMuted} />
        </Pressable>
      </View>
      <ShareDetails share={share} />
      <View style={styles.cardActions}>
        {share.isMine ? null : (
          <Pressable
            onPress={() => Linking.openURL(directionsUrl(share)).catch((e) => showError('Couldn’t open directions', e))}
            accessibilityRole="button"
            style={({ pressed }) => [styles.action, { backgroundColor: c.accent, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="navigate-outline" size={18} color={c.accentText} />
            <Text style={[styles.actionText, { color: c.accentText }]}>Directions</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push('/locate')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="people-outline" size={18} color={c.text} />
          <Text style={[styles.actionText, { color: c.text }]}>Locate</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Every unit's HQ from the directory is drawn too, under the pins and shares; their
// marker IDs are kept apart as well.
const UNIT_PREFIX = 'unit:';

// Dark, so HQs stand apart from the layer colours, the accent and Locate's purple.
const UNIT_HQ_COLOR = '#212529';

type PositionedUnit = DirectoryUnit & LatLng;

function hasPosition(u: DirectoryUnit): u is PositionedUnit {
  return u.latitude != null && u.longitude != null;
}

// A tapped unit HQ: where it is, and ways to get there, call it or see its details.
function UnitCard({ unit, c, onClose }: { unit: PositionedUnit; c: Palette; onClose: () => void }) {
  const address = formatAddress(unit.address);
  const tel = dialable(unit.phone);
  const meta = [unit.code, 'Unit HQ'].filter(Boolean).join('  ·  ');

  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.cardHeader}>
        <Ionicons name="business" size={22} color={c.accent} style={styles.cardIcon} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
            {unit.name}
          </Text>
          <Text style={[styles.cardMeta, { color: c.textMuted }]}>{meta}</Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
          <Ionicons name="close-circle" size={26} color={c.textMuted} />
        </Pressable>
      </View>
      {address ? (
        <View style={styles.cardRow}>
          <Ionicons name="location-outline" size={16} color={c.textMuted} />
          <Text style={[styles.cardText, { color: c.text }]}>{address}</Text>
        </View>
      ) : null}
      <View style={styles.cardActions}>
        <Pressable
          onPress={() => Linking.openURL(directionsUrl(unit)).catch((e) => showError('Couldn’t open directions', e))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.accent, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="navigate-outline" size={18} color={c.accentText} />
          <Text style={[styles.actionText, { color: c.accentText }]}>Directions</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: '/unit', params: { id: unit.id } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.action, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="information-circle-outline" size={18} color={c.text} />
          <Text style={[styles.actionText, { color: c.text }]}>Details</Text>
        </Pressable>
        {tel ? (
          <Pressable
            onPress={() => Linking.openURL(`tel:${tel}`).catch((e) => showError('Couldn’t make the call', e))}
            accessibilityRole="button"
            accessibilityLabel={`Call ${unit.name}`}
            style={({ pressed }) => [styles.iconAction, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="call-outline" size={18} color={c.text} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function MapScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { location, layer, layers, locations, error: contextError, reload } = useMapContext();
  const { pins, key, error, refresh } = useMapPins();
  const { online } = useOffline();
  const { shares, error: sharesError } = useLocationShares(location?.id);
  const { units } = useDirectory();
  const hqs = useMemo(() => (units ?? []).filter(hasPosition), [units]);
  // The selected unit's own HQ, framed along with its pins.
  const home = hqs.find((u) => u.id === location?.id) ?? null;
  // A share to show, when opened from Locate, or a pin, from Search (which selects its unit
  // first).
  const { share: focusShare, pin: focusPin } = useLocalSearchParams<{ share?: string; pin?: string }>();
  const showsUserLocation = useUserLocation();
  const map = useRef<MapCanvasHandle>(null);
  const camera = useRef<Camera>(DEFAULT_CAMERA);
  const fitted = useRef<string | null>(null);
  // Where this device is, if location is allowed, to frame along with the pins: undefined
  // while still looking. Looked for again once Android grants permission.
  const [here, setHere] = useState<LatLng | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    userPosition(false, 4000).then((p) => !cancelled && setHere(p));
    return () => {
      cancelled = true;
    };
  }, [showsUserLocation]);
  const [locating, setLocating] = useState(false);
  // Opened on a share or a pin: start with it selected.
  const [selectedId, setSelectedId] = useState<string | null>(
    focusShare ? SHARE_PREFIX + focusShare : (focusPin ?? null),
  );
  const selected = pins?.find((p) => p.id === selectedId) ?? null;
  const selectedShare = selectedId?.startsWith(SHARE_PREFIX)
    ? (shares?.find((s) => SHARE_PREFIX + s.id === selectedId) ?? null)
    : null;
  const selectedUnit = selectedId?.startsWith(UNIT_PREFIX)
    ? (hqs.find((u) => UNIT_PREFIX + u.id === selectedId) ?? null)
    : null;

  // Frame the pins, shares, the unit's HQ and this device whenever a different unit or
  // layer has loaded (or failed to), or go to the share or pin it was opened on.
  useEffect(() => {
    // A pin doesn't move, so there's nothing else to wait for, and it's only gone to once.
    const pin = focusPin ? pins?.find((p) => p.id === focusPin) : undefined;
    if (pin) {
      const fitKey = `${key}|${pin.id}`;
      if (fitted.current === fitKey) return;
      fitted.current = fitKey;
      map.current?.setCamera({ latitude: pin.latitude, longitude: pin.longitude, zoom: 16 });
      return;
    }
    if ((!pins && !error) || (!shares && !sharesError) || here === undefined) return;
    const focus = focusShare ? shares?.find((s) => s.id === focusShare) : undefined;
    const fitKey = `${key}|${focus?.id ?? ''}|${home ? 'home' : ''}|${here ? 'here' : ''}`;
    if (fitted.current === fitKey) return;
    fitted.current = fitKey;
    if (focus) {
      map.current?.setCamera({ latitude: focus.latitude, longitude: focus.longitude, zoom: 15 });
      return;
    }
    // A selection from the last unit or layer matches nothing here, so shows no card.
    const points: LatLng[] = [...(pins ?? []), ...(shares ?? []), ...(home ? [home] : []), ...(here ? [here] : [])];
    if (points.length > 0) map.current?.setCamera(cameraFor(points));
  }, [pins, error, shares, sharesError, home, here, key, focusShare, focusPin]);

  // Zoom in on this device, asking for permission if it hasn't been given yet.
  const showMe = async () => {
    setLocating(true);
    const position = await userPosition(true);
    setLocating(false);
    if (position) map.current?.setCamera({ ...position, zoom: 16 });
    else
      Alert.alert(
        'Couldn’t find your location',
        'Check that Location Services are on and that Tally is allowed to use your location in Settings.',
      );
  };

  const layerIds = layers.map((l) => l.id);
  // Unit HQs first, so the pins and shares draw over them. A unit without a code shows a
  // building.
  const markers: MapMarker[] = hqs.map((u) => ({
    id: UNIT_PREFIX + u.id,
    title: u.name,
    latitude: u.latitude,
    longitude: u.longitude,
    color: UNIT_HQ_COLOR,
    ...(u.code ? { label: u.code } : { icon: 'business' as const }),
  }));
  for (const p of pins ?? []) {
    markers.push({
      id: p.id,
      title: p.title,
      latitude: p.latitude,
      longitude: p.longitude,
      color: layerColor(layerIds, p.layer?.id ?? null, c.accent),
      icon: pinTypeInfo(p.type)?.icon,
    });
  }
  // Members sharing their location, on top of the pins. One that has stopped sharing
  // but still shows (for 7 minutes after its last update) is grey.
  for (const s of shares ?? []) {
    markers.push({
      id: SHARE_PREFIX + s.id,
      title: s.isMine ? `${s.name} (you)` : s.name,
      latitude: s.latitude,
      longitude: s.longitude,
      color: s.active ? LOCATE_COLOR : c.textMuted,
      label: initials(s.name),
    });
  }
  const circles = (shares ?? [])
    .filter((s) => s.accuracy !== null && s.accuracy > 0)
    .map((s) => ({
      id: SHARE_PREFIX + s.id,
      latitude: s.latitude,
      longitude: s.longitude,
      radius: s.accuracy ?? 0,
      color: s.active ? LOCATE_COLOR : c.textMuted,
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
          location && online ? (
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
          <Text style={[styles.message, { color: c.textMuted }]}>You don’t belong to any units yet.</Text>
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
        circles={circles}
        onMarkerPress={setSelectedId}
        onMapPress={() => setSelectedId(null)}
        onCameraMove={(next) => {
          camera.current = next;
        }}
        showsUserLocation={showsUserLocation}
      />
      <View style={[styles.top, { top: (HEADER_OVER_MAP ? headerHeight : 0) + 12 }]} pointerEvents="box-none">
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
              {shares?.length ? `  ·  ${shares.length} sharing` : ''}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={c.textMuted} />
        </Pressable>
        <OfflineNotice style={styles.banner} />
        <SopNoteBanner locationId={location.id} place="MAP" style={styles.banner} />
      </View>
      <View
        style={[
          styles.bottom,
          { paddingBottom: (Platform.OS === 'ios' ? insets.bottom + IOS_TAB_BAR_HEIGHT : 0) + 12 },
        ]}
        pointerEvents="box-none"
      >
        {Platform.OS === 'web' ? null : (
          <Pressable
            onPress={showMe}
            disabled={locating}
            accessibilityRole="button"
            accessibilityLabel="Show me on the map"
            style={({ pressed }) => [styles.locate, { backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 }]}
          >
            {locating ? <ActivityIndicator color={c.accent} /> : <Ionicons name="locate" size={22} color={c.accent} />}
          </Pressable>
        )}
        {selected ? (
          <PinCard pin={selected} c={c} onClose={() => setSelectedId(null)} />
        ) : selectedShare ? (
          <ShareCard share={selectedShare} c={c} onClose={() => setSelectedId(null)} />
        ) : selectedUnit ? (
          <UnitCard unit={selectedUnit} c={c} onClose={() => setSelectedId(null)} />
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
  top: { position: 'absolute', left: 12, right: 12, gap: 8 },
  banner: {
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  picker: {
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
  bottom: { position: 'absolute', left: 12, right: 12, bottom: 0, gap: 12 },
  // Sits above whichever card is showing.
  locate: {
    alignSelf: 'flex-end',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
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
