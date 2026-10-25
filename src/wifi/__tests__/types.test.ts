import { fromRemote } from '../types';

describe('fromRemote', () => {
  it('numbers the networks and names an open one nopass', () => {
    expect(
      fromRemote([
        { title: 'Shed', ssid: 'Shed', password: 'pw', security: 'WPA', hidden: false },
        { title: 'Guest', ssid: 'Open', password: '', security: 'NONE', hidden: true },
      ]),
    ).toEqual([
      { id: '0', title: 'Shed', ssid: 'Shed', password: 'pw', security: 'WPA', hidden: false },
      { id: '1', title: 'Guest', ssid: 'Open', password: '', security: 'nopass', hidden: true },
    ]);
  });
});
