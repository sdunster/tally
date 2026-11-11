import { router } from 'expo-router';
import { createContext, use, useCallback } from 'react';

// Whether onboarding was opened by someone who already has units (from Profile), as a modal
// over the app, rather than being the whole app for someone with none.
export const AddingUnitContext = createContext(false);

// Leaves onboarding for the app: closes the modal back to where they were, or replaces the
// onboarding screens (the whole app until now) with it.
export function useLeaveOnboarding(): () => void {
  const adding = use(AddingUnitContext);
  return useCallback(() => {
    if (adding) router.dismissTo('/');
    else router.replace('/');
  }, [adding]);
}
