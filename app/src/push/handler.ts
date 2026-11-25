import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// How a notification is shown while Tally is open. There is one handler for the whole
// app, so it lives here rather than with any one feature: Locate's "Stopped sharing"
// (often while the app is open, which is when a share runs out) and the pushes of the
// API's notifications both show as a banner. Imported once, by the root layout.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}
