export type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

export type WifiNetwork = {
  // Its place in the list, which the detail screen is opened with.
  id: string;
  // What the list shows, such as "Shed" or "Training room".
  title: string;
  ssid: string;
  // Empty for an open network.
  password: string;
  security: WifiSecurity;
  hidden: boolean;
};

// A network as SESLogin's `wifiNetworks` query returns it.
export type RemoteWifiNetwork = Omit<WifiNetwork, 'id' | 'security'> & { security: 'WPA' | 'WEP' | 'NONE' };

export type WifiDownload = {
  // Changes whenever any network does. Sent back as `knownVersion` next time.
  version: string;
  // Null when the version sent was already current.
  networks: RemoteWifiNetwork[] | null;
};

export type WifiApi = {
  download: (knownVersion: string | null) => Promise<WifiDownload>;
};

export function fromRemote(networks: RemoteWifiNetwork[]): WifiNetwork[] {
  return networks.map((n, index) => ({
    ...n,
    id: String(index),
    security: n.security === 'NONE' ? 'nopass' : n.security,
  }));
}
