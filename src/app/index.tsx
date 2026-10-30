import { Redirect, type Href } from 'expo-router';

import { HIDE_FEED } from '@/flags';
import { screenshotRoute } from '@/mocks/screenshots';
import { useTabBar } from '@/tabs/TabBarContext';

// Where Tally opens: the Feed, or with the Feed hidden, the first tab.
export default function Index() {
  const { tabs } = useTabBar();
  if (screenshotRoute) return <Redirect href={screenshotRoute as Href} />;
  if (!HIDE_FEED) return <Redirect href="/feed" />;
  // Read from the device's database at launch, which takes a moment.
  if (!tabs) return null;
  const first = tabs[0];
  return <Redirect href={(first ? `/(tabs)/(${first.id})/${first.screen}` : '/(tabs)/(more)/more') as Href} />;
}
