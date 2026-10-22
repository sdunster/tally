import { Redirect } from 'expo-router';

// On Android the OAuth redirect (tally://oauth/callback) can arrive as a deep link
// after expo-auth-session has already handled it. Send it back to the app root.
export default function OAuthCallback() {
  return <Redirect href="/" />;
}
