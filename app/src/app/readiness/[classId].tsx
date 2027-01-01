import { Redirect, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/auth/AuthContext';
import { RedirectWhenShown } from '@/components/RedirectWhenShown';
import { needsOnboarding } from '@/join/onboarding';
import { pendingReadiness, readinessHref } from '@/readiness/link';
import { useUnits } from '@/units/UnitsContext';

// A vehicle's QR code: `https://tally.sdunster.com/readiness/<type>?id=<call sign>`, which the
// app opens through universal links, or the same after `tally://`. Goes on to that vehicle's
// checks. Signed out, or in no unit yet, it's remembered until they can do one.
export default function ReadinessLinkScreen() {
  const { status } = useAuth();
  const { units } = useUnits();
  const link = useLocalSearchParams<{ classId: string; id?: string }>();

  if (status === 'loading') return null;
  if (status === 'signedOut') {
    pendingReadiness.set(link);
    return <Redirect href="/sign-in" />;
  }
  if (needsOnboarding(true, units)) {
    pendingReadiness.set(link);
    return <RedirectWhenShown href="/onboarding" />;
  }
  return <RedirectWhenShown href={readinessHref(link)} withAnchor />;
}
