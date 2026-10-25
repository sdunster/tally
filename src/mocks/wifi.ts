import type { RemoteWifiNetwork, WifiApi } from '@/wifi/types';

// A stand-in for SESLogin's `wifiNetworks`, used with EXPO_PUBLIC_MOCK_AUTH=1. The
// networks are invented.

const networks: RemoteWifiNetwork[] = [
  { title: 'Shed', ssid: 'Mock-Shed', password: 'correct horse battery', security: 'WPA', hidden: false },
  { title: 'Training room', ssid: 'Mock-Training', password: 'sandbags;123', security: 'WPA', hidden: true },
  { title: 'Guest', ssid: 'Mock Guest', password: '', security: 'NONE', hidden: false },
];
const VERSION = 'mock-1';

export const mockWifiApi: WifiApi = {
  async download(knownVersion) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { version: VERSION, networks: knownVersion === VERSION ? null : networks };
  },
};
