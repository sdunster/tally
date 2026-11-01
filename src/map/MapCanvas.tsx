import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, type Region } from 'react-native-maps';

import type { Camera } from './geo';
import type { MapCanvasHandle, MapCanvasProps } from './MapCanvas.types';

export type { MapCanvasHandle, MapCanvasProps, MapCircle, MapMarker } from './MapCanvas.types';

// Zoom n shows about 360 / 2^n degrees across; react-native-maps works in regions.
function toRegion({ latitude, longitude, zoom }: Camera): Region {
  const delta = 360 / 2 ** zoom;
  return { latitude, longitude, latitudeDelta: delta, longitudeDelta: delta };
}

function toCamera({ latitude, longitude, longitudeDelta }: Region): Camera {
  return { latitude, longitude, zoom: Math.log2(360 / Math.max(longitudeDelta, 1e-6)) };
}

// The map: Apple Maps on iOS, Google Maps on Android (react-native-maps, which Expo Go
// includes). The web preview has its own stand-in in MapCanvas.web.tsx.
export function MapCanvas({
  ref,
  style,
  initialCamera,
  markers,
  circles,
  onMarkerPress,
  onMapPress,
  onCameraMove,
  showsUserLocation,
}: MapCanvasProps & { ref?: Ref<MapCanvasHandle> }) {
  const map = useRef<MapView>(null);
  // A marker with a view inside is redrawn on every frame while tracksViewChanges is on,
  // which is slow with many. Leave it on until the icon font has loaded and had time to
  // draw, then freeze the markers; a marker that changes gets a new key, so it is drawn
  // afresh.
  const [fontsLoaded] = useFonts(Ionicons.font);
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    if (!fontsLoaded) return;
    const timer = setTimeout(() => setTracking(false), 500);
    return () => clearTimeout(timer);
  }, [fontsLoaded]);
  // Only the first region: a new initialRegion would not move the map anyway.
  const [initialRegion] = useState(() => toRegion(initialCamera));
  // A move asked for before the map is ready would be dropped, so it waits until then.
  const ready = useRef(false);
  const pending = useRef<Camera | null>(null);

  useImperativeHandle(ref, () => ({
    setCamera: (camera) => {
      if (ready.current) map.current?.animateToRegion(toRegion(camera));
      else pending.current = camera;
    },
  }));

  return (
    <MapView
      ref={map}
      style={style}
      initialRegion={initialRegion}
      showsUserLocation={showsUserLocation}
      // The screen has its own button for this.
      showsMyLocationButton={false}
      showsCompass
      onMapReady={() => {
        ready.current = true;
        if (pending.current) map.current?.animateToRegion(toRegion(pending.current));
        pending.current = null;
      }}
      onPress={(e) => {
        // Android reports a tap on a marker to the map as well.
        if (e.nativeEvent.action === 'marker-press') return;
        onMapPress?.(e.nativeEvent.coordinate);
      }}
      onRegionChangeComplete={onCameraMove ? (region) => onCameraMove(toCamera(region)) : undefined}
    >
      {circles?.map((circle) => (
        <Circle
          key={circle.id}
          center={{ latitude: circle.latitude, longitude: circle.longitude }}
          radius={circle.radius}
          strokeColor={circle.color}
          strokeWidth={1}
          fillColor={`${circle.color}22`}
        />
      ))}
      {markers.map((m) =>
        m.icon || m.label ? (
          <Marker
            key={`${m.id}:${m.icon ?? m.label}:${m.color}`}
            identifier={m.id}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            title={m.title}
            tracksViewChanges={tracking}
            stopPropagation
            onPress={() => onMarkerPress?.(m.id)}
          >
            <View style={[styles.iconMarker, { backgroundColor: m.color }]}>
              {m.label ? (
                // The circle is a fixed size, so a wide label (such as WOL) would wrap to a
                // second line and push the first up out of centre. Keep it on one line and
                // shrink it to fit instead, ignoring the system text size.
                <Text
                  style={styles.label}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                  allowFontScaling={false}
                >
                  {m.label}
                </Text>
              ) : (
                <Ionicons name={m.icon} size={18} color="#fff" />
              )}
            </View>
          </Marker>
        ) : (
          <Marker
            key={m.id}
            identifier={m.id}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            title={m.title}
            pinColor={m.color}
            stopPropagation
            onPress={() => onMarkerPress?.(m.id)}
          />
        ),
      )}
    </MapView>
  );
}

const styles = StyleSheet.create({
  iconMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  label: { color: '#fff', fontSize: 12, fontWeight: '700', paddingHorizontal: 2, textAlign: 'center' },
});
