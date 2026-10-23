import { Stack } from 'expo-router';

import { ProfileButton } from '@/components/ProfileButton';
import { SignInProvider } from '@/signin/SignInContext';

export default function SignInLayout() {
  return (
    <SignInProvider>
      <Stack screenOptions={{ headerLargeTitle: true, headerRight: () => <ProfileButton /> }}>
        <Stack.Screen name="signin" options={{ title: 'Sign in' }} />
        <Stack.Screen name="signout-forgot" options={{ headerLargeTitle: false, title: 'Sign out' }} />
        <Stack.Screen name="signout-category" options={{ headerLargeTitle: false, title: 'What did you do?' }} />
        <Stack.Screen name="signout-confirm" options={{ headerLargeTitle: false, title: 'Confirm' }} />
      </Stack>
    </SignInProvider>
  );
}
