import * as Notifications from 'expo-notifications';
// Imported by name: ESLint's import/namespace rule can't see this enum as a member of the
// namespace import (it reads the `declare enum` in the package's types).
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

// The system notification Locate shows when sharing stops. The one for the share
// running its course is scheduled when sharing starts, so the phone shows it on time
// even if Tally has been suspended or closed by then; stopping any other way replaces
// it with one shown straight away.

const END_ID = 'tally.locate.ended';
const CHANNEL_ID = 'locate';

let ready: Promise<boolean> | null = null;

// Show Locate's notification even while Tally is open, since that's often when a
// share runs out.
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

// Ask once for permission to notify, and set up the Android channel. A refusal only
// means no notification: sharing still works and still stops.
export function prepareNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(false);
  ready ??= (async () => {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: 'Location sharing',
          importance: AndroidImportance.DEFAULT,
        });
      }
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return true;
      if (!current.canAskAgain) return false;
      return (await Notifications.requestPermissionsAsync()).granted;
    } catch {
      return false;
    }
  })();
  return ready;
}

function endedContent(unitName: string): Notifications.NotificationContentInput {
  return {
    title: 'Stopped sharing your location',
    body: `Your time sharing with ${unitName} is up. Members can no longer see where you are.`,
  };
}

// Schedule "Stopped sharing" for when the share ends, replacing any scheduled before.
export async function scheduleEndNotification(endsAt: number, unitName: string): Promise<void> {
  if (!(await prepareNotifications())) return;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: END_ID,
      content: endedContent(unitName),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: endsAt * 1000,
        channelId: CHANNEL_ID,
      },
    });
  } catch {
    // No notification, but sharing is unaffected.
  }
}

// Sharing stopped before its time (or for a reason other than running its course):
// drop the scheduled notification and show one now saying why.
export async function notifyStopped(body: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(END_ID);
    if (!(await prepareNotifications())) return;
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Stopped sharing your location', body },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // Best effort.
  }
}

export async function cancelEndNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(END_ID).catch(() => {});
}
