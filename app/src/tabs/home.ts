import type { Href } from 'expo-router';

import type { MiniApp } from '@/apps/registry';
import { HIDE_FEED } from '@/flags';

// Where Tally opens: the Feed, or with the Feed hidden, the first tab. Null until the tabs
// have been read from the device's database, which takes a moment at launch.
export function homeHref(tabs: readonly MiniApp[] | null): Href | null {
  if (!HIDE_FEED) return '/feed';
  if (!tabs) return null;
  const first = tabs[0];
  return (first ? `/(tabs)/(${first.id})/${first.screen}` : '/(tabs)/(more)/more') as Href;
}
