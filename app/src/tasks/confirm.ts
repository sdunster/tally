import { Alert, Platform } from 'react-native';

// Ask before doing something that can't be undone. Alert.alert has no buttons on web,
// so the web preview uses the browser's own dialog instead; either way the question
// is always asked.
export function confirm(
  title: string,
  message: string | undefined,
  action: string,
  onConfirm: () => void,
  destructive = false,
) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(message ? `${title}\n\n${message}` : title)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

export function showError(title: string, e: unknown) {
  const message = e instanceof Error ? e.message : 'Something went wrong.';
  if (Platform.OS === 'web') {
    globalThis.alert?.(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}
