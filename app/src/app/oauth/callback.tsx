import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

// On Android the OAuth redirect (tally://oauth/callback) can arrive as a deep link
// after expo-auth-session or expo-web-browser has already handled it. Send it back to
// the app root, except after adding a passkey (`?passkey=saved`, from the web app's
// add-passkey page), when Profile › Passkeys is underneath: go back to it.
export default function OAuthCallback() {
  const { passkey } = useLocalSearchParams<{ passkey?: string }>();
  const backToPasskeys = passkey !== undefined && router.canGoBack();
  useEffect(() => {
    if (backToPasskeys) router.back();
  }, [backToPasskeys]);
  return backToPasskeys ? null : <Redirect href="/" />;
}
