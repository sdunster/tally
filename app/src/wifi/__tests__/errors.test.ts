import { withoutElapsed } from '../errors';

describe('withoutElapsed', () => {
  it('drops the time the library adds to its errors', () => {
    expect(withoutElapsed('Unable to connect to /Unit WiFi (elapsed: 5.21s)')).toBe('Unable to connect to /Unit WiFi');
    expect(withoutElapsed('Invalid SSID. (elapsed: unavailable)')).toBe('Invalid SSID.');
  });

  it('leaves any other message alone', () => {
    expect(withoutElapsed('Unable to connect to /Shed (back)')).toBe('Unable to connect to /Shed (back)');
  });
});
