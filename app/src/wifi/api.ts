import type { UncheckedGraphQLRequest } from '@/api/graphql';

import type { WifiApi, WifiDownload } from './types';

// SESLogin's `wifiNetworks`, which only answers signed-in users.
export function createWifiApi(request: UncheckedGraphQLRequest): WifiApi {
  return {
    async download(knownVersion) {
      const data = await request<{ wifiNetworks: WifiDownload }>(
        `query TallyWifiNetworks($knownVersion: String) {
          wifiNetworks(knownVersion: $knownVersion) {
            version
            networks { title ssid password security hidden }
          }
        }`,
        { knownVersion },
      );
      return data.wifiNetworks;
    },
  };
}
