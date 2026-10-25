import type { WifiNetwork } from './types';

// The fields of a WiFi QR code escape these with a backslash.
function escape(value: string) {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

// The text of a QR code that joins the network when scanned with a phone's camera, in the
// format iOS and Android cameras read: WIFI:T:<security>;S:<ssid>;P:<password>;H:true;;
export function wifiQrPayload(network: Pick<WifiNetwork, 'ssid' | 'password' | 'security' | 'hidden'>) {
  let text = `WIFI:T:${network.security};S:${escape(network.ssid)};`;
  if (network.security !== 'nopass') text += `P:${escape(network.password)};`;
  if (network.hidden) text += 'H:true;';
  return `${text};`;
}
