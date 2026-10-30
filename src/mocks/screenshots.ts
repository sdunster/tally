import { Platform, Settings } from 'react-native';

import { mockAuth } from '@/auth/config';

// The screen to open at launch for App Store screenshots, from the launch argument
// `-screenshotRoute /(tabs)/(contacts)/contacts` (see scripts/app-store-screenshots.sh). With it
// set, Tally signs in as the mock member and goes straight there. Mock mode only, so never
// in a release build.
export const screenshotRoute: string | null =
  mockAuth && Platform.OS === 'ios' ? ((Settings.get('screenshotRoute') as string | undefined) ?? null) : null;
