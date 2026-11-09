import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Platform } from 'react-native';

// Whether there's an image on the clipboard, kept up to date while the screen is focused,
// and a function to check again. Asking only looks at what kind of content is there, so iOS
// doesn't show its paste prompt until the image is read. On the web asking would prompt, so
// it never does.
export function useClipboardHasImage(): [boolean, () => void] {
  const [hasImage, setHasImage] = useState(false);

  const check = useCallback(() => {
    if (Platform.OS === 'web') return;
    Clipboard.hasImageAsync().then(setHasImage, () => setHasImage(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') return;
      check();
      const app = AppState.addEventListener('change', (state) => state === 'active' && check());
      const clipboard = Clipboard.addClipboardListener(check);
      return () => {
        app.remove();
        clipboard.remove();
      };
    }, [check]),
  );

  return [hasImage, check];
}
