import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';

import type { Camera } from './geo';
import type { MapCanvasHandle, MapCanvasProps } from './MapCanvas.types';

export type { MapCanvasHandle, MapCanvasProps, MapMarker } from './MapCanvas.types';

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

  useImperativeHandle(ref, () => ({
    setCamera: (camera) => map.current?.animateToRegion(toRegion(camera)),
  }));

  return (
    <MapView
      ref={map}
      style={style}
      initialRegion={initialRegion}
      showsUserLocation={showsUserLocation}
      showsMyLocationButton={showsUserLocation}
      showsCompass
      onPress={(e) => {
        // Android reports a tap on a marker to the map as well.
        if (e.nativeEvent.action === 'marker-press') return;
        onMapPress?.(e.nativeEvent.coordinate);
      }}
      onRegionChangeComplete={onCameraMove ? (region) => onCameraMove(toCamera(region)) : undefined}
    >
      {markers.map((m) =>
        m.icon ? (
          <Marker
            key={`${m.id}:${m.icon}:${m.color}`}
            identifier={m.id}
            coordinate={{ latitude: m.latitude, longitude: m.longitude }}
            title={m.title}
            tracksViewChanges={tracking}
            stopPropagation
            onPress={() => onMarkerPress?.(m.id)}
          >
            <View style={[styles.iconMarker, { backgroundColor: m.color }]}>
              <Ionicons name={m.icon} size={18} color="#fff" />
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
});
