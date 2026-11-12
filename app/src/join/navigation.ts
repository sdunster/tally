import { router } from 'expo-router';
import { createContext, use, useCallback } from 'react';

// Whether onboarding was opened by someone who already has units (from Profile), as a modal
// over the app, rather than being the whole app for someone with none.
export const AddingUnitContext = createContext(false);

// Leaves onboarding for the app once a unit is made or joined. Someone adding a unit closes the
// modal back to where they were. For someone with none until now there is nothing to do: the
// root layout swaps onboarding for the app as soon as their first unit loads (`enterApp`).
export function useLeaveOnboarding(): () => void {
  return useLeaveForApp(use(AddingUnitContext));
}

// `useLeaveOnboarding` for screens outside onboarding's stack, such as `join`, which say
// themselves whether the person already had units.
export function useLeaveForApp(adding: boolean): () => void {
  return useCallback(() => {
    if (adding) router.dismissTo('/');
  }, [adding]);
}

// Replaces everything on the stack with the app, when someone's first unit loads. Only the root
// layout calls it, so it runs once: Expo Router queues navigation, and a second call would see
// the old stack and pop one that is already gone. Replacing alone would swap out only the top
// screen, such as `join` pushed over onboarding, and leave onboarding beneath the app.
export function enterApp() {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}
