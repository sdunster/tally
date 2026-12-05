import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { LinkedDocument } from '@/linkeddocuments/types';
import type { LinkedNote } from '@/linkednotes/types';
import type { Asset } from '@/uploads/types';

// Mirrors the API's Map GraphQL types. Timestamps are Unix seconds; positions are
// WGS 84 degrees.

// What a pin marks, shown as its icon. The API may add more, so a pin can carry a
// type this build doesn't know; see pinTypeInfo.
export type MapPinType = 'ACCESS' | 'ENTRY' | 'FLOOD' | 'HAZARD';

export type MapLocation = { id: string; name: string };

export type MapLayer = { id: string; name: string; locationId: string };

export type MapPin = {
  id: string;
  // Null for a plain pin.
  type: MapPinType | null;
  title: string;
  latitude: number;
  longitude: number;
  // Free text, as typed; empty when there is none.
  address: string;
  // A longer note about the place, plain text; empty when there is none.
  note: string;
  // Attached photos (at most 10), in order. Their URLs may be relative: see resolveApiUrl.
  photos: Asset[];
  photoAssetIds: string[];
  // Linked notes of the unit, in order, by title; ones deleted since are left out of `notes`
  // but stay in `noteIds`.
  notes: LinkedNote[];
  noteIds: string[];
  // The documents (beta) it links, like `notes`.
  documents: LinkedDocument[];
  documentIds: string[];
  locationId: string;
  layer: { id: string; name: string } | null;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

// The editable fields of a pin. Every field is sent on save, so a null layer takes the
// pin off its layer and a null type makes it a plain pin.
export type MapPinInput = {
  type: MapPinType | null;
  title: string;
  latitude: number;
  longitude: number;
  address: string;
  note: string;
  layerId: string | null;
  // Replaces the attached photos, in order ([] for none). Left out, they stay as they are.
  photoAssetIds?: string[];
  // Replaces the linked notes, in order ([] for none). Left out, they stay as they are.
  noteIds?: string[];
  documentIds?: string[];
};

export type MapApi = {
  mapLayers(locationId: string): Promise<MapLayer[]>;
  // By title.
  mapPins(locationId: string, layerId: string | null): Promise<MapPin[]>;
  mapPin(id: string): Promise<MapPin | null>;
  createMapPin(locationId: string, input: MapPinInput): Promise<MapPin>;
  updateMapPin(id: string, expectedVersion: number, input: MapPinInput): Promise<MapPin>;
  deleteMapPin(id: string): Promise<void>;
  createMapLayer(locationId: string, name: string): Promise<MapLayer>;
  renameMapLayer(id: string, name: string): Promise<MapLayer>;
  deleteMapLayer(id: string): Promise<void>;
};

export type IconName = ComponentProps<typeof Ionicons>['name'];

export const MAP_PIN_TYPES: { value: MapPinType; label: string; icon: IconName }[] = [
  { value: 'ACCESS', label: 'Access', icon: 'lock-closed' },
  { value: 'ENTRY', label: 'Entry', icon: 'enter' },
  { value: 'FLOOD', label: 'Flood', icon: 'water' },
  { value: 'HAZARD', label: 'Hazard', icon: 'warning' },
];

// A type's label and icon: null for a plain pin, and a generic icon for a type this
// build doesn't know yet.
export function pinTypeInfo(type: string | null): { label: string; icon: IconName } | null {
  if (!type) return null;
  const known = MAP_PIN_TYPES.find((t) => t.value === type);
  if (known) return known;
  const words = type.toLowerCase().replace(/_/g, ' ');
  return { label: words.charAt(0).toUpperCase() + words.slice(1), icon: 'flag' };
}
