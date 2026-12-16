import { router, useNavigation, type Href } from 'expo-router';
import { StackActions } from 'expo-router/react-navigation';
import { createContext, use, useCallback } from 'react';

// Whether onboarding was opened by someone who already has units (from Profile), as a modal
// over the app, rather than being the whole app for someone with none.
export const AddingUnitContext = createContext(false);

// Leaves onboarding for the app once a unit is made or joined. Someone adding a unit closes the
// modal back to where they were. For someone with none until now there is nothing to do: the
// root layout swaps onboarding for the app as soon as their first unit loads (`enterApp`).
export function useLeaveOnboarding(): (unitName: string) => void {
  return useLeaveForApp(use(AddingUnitContext));
}

// `useLeaveOnboarding` for screens outside onboarding's stack, such as `join`, which say
// themselves whether the person already had units. Having another unit now, they are welcomed
// to it and told how to switch between units.
export function useLeaveForApp(adding: boolean): (unitName: string) => void {
  const root = useNavigation('/');
  return useCallback(
    (unitName: string) => {
      if (!adding) return;
      // Back to the bottom of the root stack, the app's tabs, closing Profile too. Not
      // `router.dismissTo('/')`: `/` is `index`, which redirects into the tabs and so is never
      // on the stack, and not finding it, dismissTo replaced onboarding with the app, in the modal.
      root.dispatch(StackActions.popToTop());
      router.push({ pathname: '/unit-welcome', params: { name: unitName } });
    },
    [adding, root],
  );
}

// Replaces everything on the stack with the app, when someone's first unit loads. Only the root
// layout calls it, so it runs once: Expo Router queues navigation, and a second call would see
// the old stack and pop one that is already gone. Replacing alone would swap out only the top
// screen, such as `join` pushed over onboarding, and leave onboarding beneath the app. `home` is
// the app's first screen (`homeHref`). Going by way of `/` instead, which is blank and redirects
// there, slid in twice: an empty screen, then the app over it.
export function enterApp(home: Href | null) {
  if (router.canDismiss()) router.dismissAll();
  if (home) router.replace(home);
  else router.replace('/');
}
