import type { StyleProp, ViewStyle } from 'react-native';

import type { Camera, LatLng } from './geo';
import type { IconName } from './types';

// A marker with an icon or a label (a person's initials) shows it in a circle of its
// colour; one with neither is a plain pin.
export type MapMarker = LatLng & { id: string; title: string; color: string; icon?: IconName; label?: string };

// A shaded circle on the map, such as how accurate a shared position is.
export type MapCircle = LatLng & { id: string; radius: number; color: string };

export type MapCanvasProps = {
  style?: StyleProp<ViewStyle>;
  // Where the map starts; move it later with the ref's `setCamera`.
  initialCamera: Camera;
  markers: MapMarker[];
  // Drawn under the markers.
  circles?: MapCircle[];
  onMarkerPress?: (id: string) => void;
  // A tap on the map itself, not on a marker.
  onMapPress?: (position: LatLng) => void;
  onCameraMove?: (camera: Camera) => void;
  showsUserLocation?: boolean;
};

export type MapCanvasHandle = { setCamera: (camera: Camera) => void };
