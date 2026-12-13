// react-native-wifi-reborn ends its iOS errors with how long joining took, such as
// "Unable to connect to /Unit WiFi (elapsed: 5.21s)". That's for debugging, so it's left
// out of what people see.
export function withoutElapsed(message: string): string {
  return message.replace(/\s*\(elapsed: [^)]*\)$/, '');
}
