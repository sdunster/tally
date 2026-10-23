// Mirrors SESLogin's Map GraphQL types. Timestamps are Unix seconds; positions are
// WGS 84 degrees.

export type MapLocation = { id: string; name: string };

export type MapLayer = { id: string; name: string; locationId: string };

export type MapPin = {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  // Free text, as typed; empty when there is none.
  address: string;
  // A longer note about the place, plain text; empty when there is none.
  note: string;
  locationId: string;
  layer: { id: string; name: string } | null;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
};

// The editable fields of a pin. Every field is sent on save, so a null layer takes the
// pin off its layer.
export type MapPinInput = {
  title: string;
  latitude: number;
  longitude: number;
  address: string;
  note: string;
  layerId: string | null;
};

export type MapApi = {
  locations(): Promise<MapLocation[]>;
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
