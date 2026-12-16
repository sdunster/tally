import type { Href } from 'expo-router';

import { RedirectWhenShown } from '@/components/RedirectWhenShown';
import { HIDE_FEED } from '@/flags';
import { pendingJoin } from '@/join/onboarding';
import { screenshotRoute } from '@/mocks/screenshots';
import { useTabBar } from '@/tabs/TabBarContext';

// Where Tally opens: the Feed, or with the Feed hidden, the first tab. A join code scanned
// before signing in comes first.
export default function Index() {
  const { tabs } = useTabBar();
  const token = pendingJoin.get();
  if (token) return <RedirectWhenShown href={{ pathname: '/join', params: { token } }} />;
  if (screenshotRoute) return <RedirectWhenShown href={screenshotRoute as Href} />;
  if (!HIDE_FEED) return <RedirectWhenShown href="/feed" />;
  // Read from the device's database at launch, which takes a moment.
  if (!tabs) return null;
  const first = tabs[0];
  return <RedirectWhenShown href={(first ? `/(tabs)/(${first.id})/${first.screen}` : '/(tabs)/(more)/more') as Href} />;
}
