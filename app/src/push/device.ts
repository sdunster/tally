import * as Application from 'expo-application';
import * as Notifications from 'expo-notifications';
// Imported by name: ESLint's import/namespace rule can't see this enum as a member of the
// namespace import (it reads the `declare enum` in the package's types).
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';

import { unregisterPushDevice } from './api';

// This device as the API's `registerPushDevice` wants it.
export type PushRegistration = {
  platform: 'APNS' | 'FCM';
  token: string;
  apnsEnvironment: 'PRODUCTION' | 'SANDBOX' | null;
  appVersion: string | null;
};

// Whether this build can receive pushes at all: not on web. An Android build without
// Firebase's google-services.json (see app.config.ts) can't get a token, which shows up as
// a registration that fails quietly.
export const pushSupported = Platform.OS === 'ios' || Platform.OS === 'android';

// The Android notification channel the API's pushes are shown in (`CHANNEL_ID` in the API's
// `push/fcm.rs`). Android 13 only shows the permission prompt once a channel exists, so it
// is made before asking.
const CHANNEL_ID = 'notifications';

let channel: Promise<void> | null = null;

function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channel ??= Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Notifications',
    description: 'Tasks, on-call changes, reservations and other news from your units',
    importance: AndroidImportance.HIGH,
  }).then(
    () => {},
    () => {
      channel = null;
    },
  );
  return channel;
}

// What the user has said about notifications: `granted`, `undetermined` (never asked, so
// asking shows the system prompt) or `denied` (only Settings can change it).
export type PushPermission = 'granted' | 'undetermined' | 'denied';

export async function pushPermission(): Promise<PushPermission> {
  await ensureChannel();
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPushPermission(): Promise<PushPermission> {
  await ensureChannel();
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

// Which APNs this build's tokens are for, from its provisioning profile: a build signed
// for development gets sandbox tokens. A simulator has no profile and uses the sandbox.
async function apnsEnvironment(): Promise<'PRODUCTION' | 'SANDBOX'> {
  try {
    const env = await Application.getIosPushNotificationServiceEnvironmentAsync();
    return env === 'production' ? 'PRODUCTION' : 'SANDBOX';
  } catch {
    return 'SANDBOX';
  }
}

// The registration for this device, from a token the OS hands over (from
// `getDevicePushTokenAsync` or a token change). Null where pushes aren't supported.
export async function registrationFor(token: Notifications.DevicePushToken): Promise<PushRegistration | null> {
  if (typeof token.data !== 'string' || !token.data) return null;
  const appVersion = Application.nativeApplicationVersion;
  if (token.type === 'ios') {
    return { platform: 'APNS', token: token.data, apnsEnvironment: await apnsEnvironment(), appVersion };
  }
  if (token.type === 'android') {
    return { platform: 'FCM', token: token.data, apnsEnvironment: null, appVersion };
  }
  return null;
}

export async function currentRegistration(): Promise<PushRegistration | null> {
  if (!pushSupported) return null;
  await ensureChannel();
  return registrationFor(await Notifications.getDevicePushTokenAsync());
}

// The registration last sent to the API this session, so signing out can take it back.
let registered: PushRegistration | null = null;

export function rememberRegistered(reg: PushRegistration | null) {
  registered = reg;
}

// At sign-out, stop this device getting the last user's notifications: a best-effort
// call with the access token being signed out. The local session is gone either way.
export async function unregisterOnSignOut(accessToken: string): Promise<void> {
  const reg = registered;
  registered = null;
  if (!reg) return;
  try {
    await unregisterPushDevice(
      createGraphQLRequest(async () => accessToken),
      reg,
    );
  } catch {
    // Offline or already signed out. The device goes when the sign-in expires, or when
    // the next person to sign in here registers it as theirs.
  }
}
