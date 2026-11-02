import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

// Whether the calling screen has been shown yet. Any app can be a tab, and every tab's
// screen mounts at launch, so screens wait for this before loading anything: otherwise
// each tab in the bar fetches its data at launch whether it's opened or not.
export function useFocusedOnce(): boolean {
  const focused = useIsFocused();
  const [seen, setSeen] = useState(focused);
  if (focused && !seen) setSeen(true);
  return seen || focused;
}

// Calls `activate` once the calling screen is shown, so an app's provider can hold off
// loading until one of its screens is opened.
export function useActivateWhenFocused(activate: () => void) {
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) activate();
  }, [focused, activate]);
}
