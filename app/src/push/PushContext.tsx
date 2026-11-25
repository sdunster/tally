import * as Notifications from 'expo-notifications';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { useNotifications } from '@/notifications/NotificationsContext';
import { useOpenNotification } from '@/notifications/useOpenNotification';

import { registerPushDevice } from './api';
import {
  currentRegistration,
  pushPermission,
  pushSupported,
  registrationFor,
  rememberRegistered,
  requestPushPermission,
  type PushPermission,
  type PushRegistration,
} from './device';
import { pushedNotification } from './logic';

type PushContextValue = {
  // False where this build can't get pushes (Android and web, for now).
  supported: boolean;
  // Null until read.
  permission: PushPermission | null;
  // Ask for permission (the system prompt), or with it refused, open Tally's page in
  // Settings, where only the user can turn it back on.
  enable: () => Promise<void>;
};

const PushContext = createContext<PushContextValue | null>(null);

// Push notifications on this device: while someone is signed in and has allowed
// notifications, tell the API this device's token (at every start, and whenever the OS
// replaces it), and refresh the inbox when a push arrives with the app open. Sits under
// NotificationsProvider. Taps are handled by <PushResponses /> under the tabs, where the
// screens they open are.
export function PushProvider({ children }: { children: ReactNode }) {
  const { status, getAccessToken } = useAuth();
  const signedIn = status === 'signedIn' && !mockAuth;
  const { refresh } = useNotifications();
  const request = useMemo(() => createGraphQLRequest(getAccessToken), [getAccessToken]);
  const [permission, setPermission] = useState<PushPermission | null>(null);

  // Read at start and on every return to the app, since it can change in Settings.
  useEffect(() => {
    if (!pushSupported) return;
    const check = () => pushPermission().then(setPermission, () => {});
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  const register = useCallback(
    async (reg: PushRegistration | null) => {
      if (!reg) return;
      await registerPushDevice(request, reg);
      rememberRegistered(reg);
    },
    [request],
  );

  useEffect(() => {
    if (!signedIn || permission !== 'granted') return;
    let cancelled = false;
    // Quiet on failure: it is tried again at the next start.
    currentRegistration()
      .then((reg) => (cancelled ? undefined : register(reg)))
      .catch(() => {});
    const sub = Notifications.addPushTokenListener((token) => {
      registrationFor(token)
        .then(register)
        .catch(() => {});
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [signedIn, permission, register]);

  useEffect(() => {
    if (!signedIn) return;
    const sub = Notifications.addNotificationReceivedListener((n) => {
      if (pushedNotification(n.request.content.data)) refresh();
    });
    return () => sub.remove();
  }, [signedIn, refresh]);

  const enable = useCallback(async () => {
    if (!pushSupported) return;
    const now = await pushPermission();
    if (now === 'denied') {
      await Linking.openSettings();
      return;
    }
    setPermission(now === 'granted' ? now : await requestPushPermission());
  }, []);

  const value = useMemo(() => ({ supported: pushSupported, permission, enable }), [permission, enable]);
  return <PushContext value={value}>{children}</PushContext>;
}

export function usePush(): PushContextValue {
  const ctx = use(PushContext);
  if (!ctx) throw new Error('usePush must be used inside PushProvider');
  return ctx;
}

// Opens what a tapped push is about: the one that launched the app, and any tapped while
// it runs. Rendered under the tabs layout, which has the apps' contexts the screens need,
// so by the time it mounts the app is signed in and on its first screen.
export function PushResponses() {
  const open = useOpenNotification();
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!pushSupported) return;
    const respond = (response: Notifications.NotificationResponse) => {
      if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const key = response.notification.request.identifier;
      if (handled.current.has(key)) return;
      handled.current.add(key);
      Notifications.clearLastNotificationResponse();
      const n = pushedNotification(response.notification.request.content.data);
      if (n) open(n);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) respond(last);
    const sub = Notifications.addNotificationResponseReceivedListener(respond);
    return () => sub.remove();
  }, [open]);

  return null;
}
