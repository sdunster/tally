import { existsSync } from 'node:fs';

import type { ConfigContext, ExpoConfig } from 'expo/config';

// Firebase's config for the Android app, which push notifications need (FCM gives the app
// its token). Not in the repo: EAS Build gets it from the GOOGLE_SERVICES_JSON file
// environment variable, and a local build reads ./google-services.json (git ignores it).
// Without either the app builds as before and Android phones get no pushes.
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ?? (existsSync('./google-services.json') ? './google-services.json' : undefined);

// Adds the settings that can't live in app.json because they're per-developer: the Google
// Maps key for Android comes from GOOGLE_MAPS_API_KEY (.env.local, or the EAS environment
// variable on EAS Build). Without it the Android map is blank; iOS uses Apple Maps. And
// Firebase's google-services.json, above.
export default ({ config }: ConfigContext): ExpoConfig =>
  ({
    ...config,
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY }],
    ],
  }) as ExpoConfig;
