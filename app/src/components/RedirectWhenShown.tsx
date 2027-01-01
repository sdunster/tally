import { router, useIsFocused, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

// `<Redirect>` for a screen that can take the place of one the root layout withholds (its
// `redirectTo`). Expo Router shows that screen before its stored state has it, so the focus
// event comes too early for `useFocusEffect`, which `<Redirect>` uses. In expo-router 58.1.0 it
// then redirects only if something happens to render the screen again, and otherwise leaves it
// blank. `useIsFocused` goes by what is showing.
//
// `withAnchor` puts the first screen of the tab it goes to underneath, to go back to.
export function RedirectWhenShown({ href, withAnchor }: { href: Href; withAnchor?: boolean }) {
  const focused = useIsFocused();
  // Nothing can navigate during the app's first render, before the root layout has mounted.
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- waiting a render is the point
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (mounted && focused) router.replace(href, { withAnchor });
    // Not on `href`, which may be a new object each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, focused]);
  return null;
}
