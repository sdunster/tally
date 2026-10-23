import type { StyleProp, ViewStyle } from 'react-native';

import type { Camera, LatLng } from './geo';

export type MapMarker = LatLng & { id: string; title: string; color: string };

export type MapCanvasProps = {
  style?: StyleProp<ViewStyle>;
  // Where the map starts; move it later with the ref's `setCamera`.
  initialCamera: Camera;
  markers: MapMarker[];
  onMarkerPress?: (id: string) => void;
  // A tap on the map itself, not on a marker.
  onMapPress?: (position: LatLng) => void;
  onCameraMove?: (camera: Camera) => void;
  showsUserLocation?: boolean;
};

export type MapCanvasHandle = { setCamera: (camera: Camera) => void };
