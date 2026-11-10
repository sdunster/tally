import * as WebBrowser from 'expo-web-browser';

// Apple requires the privacy policy to be reachable from inside the app.
export const PRIVACY_POLICY_URL = 'https://tally.sdunster.com/privacy';

export const openPrivacyPolicy = () => WebBrowser.openBrowserAsync(PRIVACY_POLICY_URL);
