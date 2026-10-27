import type { ConfigContext, ExpoConfig } from 'expo/config';

// Adds the settings that can't live in app.json because they're per-developer: the Google
// Maps key for Android comes from GOOGLE_MAPS_API_KEY (.env.local, or the EAS environment
// variable on EAS Build). Without it the Android map is blank; iOS uses Apple Maps.
export default ({ config }: ConfigContext): ExpoConfig =>
  ({
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY }],
    ],
  }) as ExpoConfig;
