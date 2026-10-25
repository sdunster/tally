import { wifiQrPayload } from '../qr';

describe('wifiQrPayload', () => {
  it('writes a WPA network', () => {
    expect(wifiQrPayload({ ssid: 'Shed', password: 'hunter22', security: 'WPA', hidden: false })).toBe(
      'WIFI:T:WPA;S:Shed;P:hunter22;;',
    );
  });

  it('escapes the special characters', () => {
    expect(wifiQrPayload({ ssid: 'a;b,c', password: 'p:"q\\', security: 'WPA', hidden: false })).toBe(
      'WIFI:T:WPA;S:a\\;b\\,c;P:p\\:\\"q\\\\;;',
    );
  });

  it('leaves out the password of an open network and marks a hidden one', () => {
    expect(wifiQrPayload({ ssid: 'Guest', password: '', security: 'nopass', hidden: true })).toBe(
      'WIFI:T:nopass;S:Guest;H:true;;',
    );
  });
});
