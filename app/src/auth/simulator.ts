import * as Device from 'expo-device';

// Whether the app is running in an iOS simulator or Android emulator, where every developer option is on. `isDevice`
// is always true on web, so the web preview isn't counted.
export const isSimulator = !Device.isDevice;
