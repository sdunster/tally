import * as Application from 'expo-application';
import * as Notifications from 'expo-notifications';
// Imported by name: ESLint's import/namespace rule can't see this enum as a member of the
// namespace import (it reads the `declare enum` in the package's types).
import { IosAuthorizationStatus } from 'expo-notifications';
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

// Whether this build can receive pushes at all. Only iPhones for now: Android needs
// Firebase set up in the app (google-services.json) before it has a token to send, and
// the API has no FCM sender yet.
export const pushSupported = Platform.OS === 'ios';

// What the user has said about notifications: `granted`, `undetermined` (never asked, so
// asking shows the system prompt) or `denied` (only Settings can change it).
export type PushPermission = 'granted' | 'undetermined' | 'denied';

export async function pushPermission(): Promise<PushPermission> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestPushPermission(): Promise<PushPermission> {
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
  if (!pushSupported || token.type !== 'ios' || typeof token.data !== 'string') return null;
  return {
    platform: 'APNS',
    token: token.data,
    apnsEnvironment: await apnsEnvironment(),
    appVersion: Application.nativeApplicationVersion,
  };
}

export async function currentRegistration(): Promise<PushRegistration | null> {
  if (!pushSupported) return null;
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
