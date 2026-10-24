import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

// Mirrors SESLogin's Locate GraphQL types (see its api/README.md "Locate"). Timestamps
// are Unix seconds; positions are WGS 84 degrees, distances metres, speeds m/s.

export type LocationShare = {
  // The sharing user's ID: a user has at most one share.
  id: string;
  // The linked member's name, or the user's email.
  name: string;
  isMine: boolean;
  locationId: string;
  location: { id: string; name: string };
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
  // When the phone took the latest fix.
  recordedAt: number;
  // When SESLogin received it.
  updatedAt: number;
  intervalSeconds: number;
  startedAt: number;
  endsAt: number;
  // 7 minutes after updatedAt: the share stops showing then.
  visibleUntil: number;
  // Still being shared; an ended share shows until visibleUntil.
  active: boolean;
};

export type SharedPosition = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
  recordedAt: number;
};

export type LocateLocation = { id: string; name: string };

export type LocateApi = {
  // Everyone sharing with the unit, most recently updated first.
  locationShares(locationId: string): Promise<LocationShare[]>;
  // The user's own share while it still shows.
  myLocationShare(): Promise<LocationShare | null>;
  startLocationShare(
    locationId: string,
    durationMinutes: number,
    intervalSeconds: number,
    position: SharedPosition,
  ): Promise<LocationShare>;
  // Fails with NOT_FOUND once the share has ended or been stopped.
  updateLocationShare(position: SharedPosition): Promise<LocationShare>;
  stopLocationShare(): Promise<boolean>;
};

type IconName = ComponentProps<typeof Ionicons>['name'];

export const DURATIONS: { minutes: number; label: string }[] = [
  { minutes: 5, label: '5 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
];

// How often the phone sends its position: 1 to 5 minutes, as SESLogin allows. Battery
// use is mostly how often the phone wakes up and gets a fix.
export const INTERVALS: { seconds: number; label: string; battery: string; icon: IconName }[] = [
  { seconds: 60, label: 'Every minute', battery: 'Higher battery use', icon: 'battery-dead' },
  { seconds: 120, label: 'Every 2 minutes', battery: 'Moderate battery use', icon: 'battery-half' },
  { seconds: 300, label: 'Every 5 minutes', battery: 'Lower battery use', icon: 'battery-full' },
];

export const DEFAULT_DURATION_MINUTES = 15;
export const DEFAULT_INTERVAL_SECONDS = 120;

// Locate's colour: its app icon, and shares on the Unit Map.
export const LOCATE_COLOR = '#7048E8';
