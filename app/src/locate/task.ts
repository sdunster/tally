import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { LOCATION_TASK, onBackgroundLocations } from './sharer';

// The background location task must be defined when the JavaScript bundle loads, before
// any screen renders, because the OS can wake Tally with updates for it. Imported once
// from the root layout. The web build has no background tasks.
if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    onBackgroundLocations(data.locations);
  });
}
