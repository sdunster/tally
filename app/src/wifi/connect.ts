import * as Location from 'expo-location';
import { Platform } from 'react-native';
import WifiManager from 'react-native-wifi-reborn';

import { withoutElapsed } from './errors';
import type { WifiNetwork } from './types';

// Undefined on web and in Expo Go, which don't have the native module.
export const canConnect = Platform.OS !== 'web' && Boolean(WifiManager);

export type ConnectResult = 'connected' | 'suggested';

// Joins this device to the network, remembered like one joined in Settings.
//
// iOS asks the user to confirm, then joins. Android 10 and later only let an app suggest
// a network: it is saved, and Android joins it when it's in range, once the user has
// allowed Tally's suggestions. Older Android joins it directly. Android needs location
// permission for either, and can't be handed a WEP network or (from 10) a hidden one, so
// those are joined with the QR code or in Settings.
export async function connectToNetwork(network: WifiNetwork): Promise<ConnectResult> {
  if (!canConnect) throw new Error('Connecting needs the Tally app on iOS or Android.');

  if (Platform.OS === 'ios') {
    try {
      await WifiManager.connectToProtectedSSID(
        network.ssid,
        network.security === 'nopass' ? null : network.password,
        network.security === 'WEP',
        network.hidden,
      );
    } catch (e) {
      throw e instanceof Error ? new Error(withoutElapsed(e.message), { cause: e }) : e;
    }
    return 'connected';
  }

  const modern = Number(Platform.Version) >= 29;
  if (network.security === 'WEP' || (modern && network.hidden)) {
    throw new Error('Android can’t add this network from an app. Scan the QR code, or join it in Settings.');
  }
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('Android needs location permission for Tally to add WiFi networks.');

  if (modern) {
    await WifiManager.suggestWifiNetwork([{ ssid: network.ssid, password: network.password }]);
    return 'suggested';
  }
  await WifiManager.connectToProtectedSSID(network.ssid, network.password, false, network.hidden);
  return 'connected';
}
