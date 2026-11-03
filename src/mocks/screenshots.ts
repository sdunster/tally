import { Platform, Settings } from 'react-native';

import { mockAuth } from '@/auth/config';

// The screen to open at launch for store screenshots. On iOS it's the launch argument
// `-screenshotRoute /(tabs)/(contacts)/contacts` (see scripts/app-store-screenshots.sh); Android
// has no launch arguments JS can read, so there it's EXPO_PUBLIC_SCREENSHOT_ROUTE, set when
// Metro starts (see scripts/play-store-screenshots.sh). With it set, Tally signs in as the mock
// member and goes straight there. Mock mode only, so never in a release build.
export const screenshotRoute: string | null = !mockAuth
  ? null
  : Platform.OS === 'ios'
    ? ((Settings.get('screenshotRoute') as string | undefined) ?? null)
    : (process.env.EXPO_PUBLIC_SCREENSHOT_ROUTE ?? null);
