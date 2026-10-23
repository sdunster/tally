import { useImperativeHandle, useRef, useState, type Ref } from 'react';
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
      {markers.map((m) => (
        <Marker
          key={m.id}
          identifier={m.id}
          coordinate={{ latitude: m.latitude, longitude: m.longitude }}
          title={m.title}
          pinColor={m.color}
          stopPropagation
          onPress={() => onMarkerPress?.(m.id)}
        />
      ))}
    </MapView>
  );
}
