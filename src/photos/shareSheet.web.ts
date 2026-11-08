// react-native-share needs its native side as soon as it loads, and the web preview can't
// share photos (see canSharePhotos).
export async function openShareSheet(): Promise<boolean> {
  return false;
}
