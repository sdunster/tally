import { createContext, useContext } from "react";

export const SignOutContext = createContext<(() => void) | undefined>(
  undefined,
);

/** Sign this browser out of Tally, from inside `AuthenticatedSession`. */
export function useSignOut(): () => void {
  const signOut = useContext(SignOutContext);
  if (!signOut) {
    throw new Error("useSignOut must be used within AuthenticatedSession");
  }
  return signOut;
}
