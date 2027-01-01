import type { Href } from 'expo-router';

import { RedirectWhenShown } from '@/components/RedirectWhenShown';
import { pendingJoin } from '@/join/onboarding';
import { screenshotRoute } from '@/mocks/screenshots';
import { pendingReadiness, readinessHref } from '@/readiness/link';
import { homeHref } from '@/tabs/home';
import { useTabBar } from '@/tabs/TabBarContext';

// Where Tally opens: on its first screen (`homeHref`), unless a join code or a vehicle's
// readiness code was scanned before signing in, which comes first.
export default function Index() {
  const { tabs } = useTabBar();
  const token = pendingJoin.get();
  if (token) return <RedirectWhenShown href={{ pathname: '/join', params: { token } }} />;
  const vehicle = pendingReadiness.get();
  if (vehicle) return <RedirectWhenShown href={readinessHref(vehicle)} withAnchor />;
  if (screenshotRoute) return <RedirectWhenShown href={screenshotRoute as Href} />;
  const home = homeHref(tabs);
  return home ? <RedirectWhenShown href={home} /> : null;
}
