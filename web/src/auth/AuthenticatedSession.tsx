import { Suspense, useEffect, useState, type ReactNode } from "react";
import {
  RelayEnvironmentProvider,
  commitMutation,
  fetchQuery,
  graphql,
} from "react-relay";
import { useLocation } from "react-router";
import type { Environment } from "relay-runtime";

import LoadingIndicator from "../components/LoadingIndicator";
import RelayErrorBoundary from "../components/RelayErrorBoundary";
import { Button } from "../components/ui/Button";
import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelTitle,
} from "../components/ui/Panel";
import { createMemberEnvironment } from "../lib/environments";
import { startSignIn } from "../lib/oauth";
import { clearSession, getSession, onSignedOutElsewhere } from "../lib/session";
import type { AuthenticatedSessionCurrentSignInQuery } from "./__generated__/AuthenticatedSessionCurrentSignInQuery.graphql";
import type { AuthenticatedSessionRevokeMutation } from "./__generated__/AuthenticatedSessionRevokeMutation.graphql";
import { SignOutContext } from "./useSignOut";
import ViewerProvider from "./ViewerProvider";

const currentSignInQuery = graphql`
  query AuthenticatedSessionCurrentSignInQuery {
    tallyViewer {
      signIns {
        id
        isCurrent
      }
    }
  }
`;

const revokeMutation = graphql`
  mutation AuthenticatedSessionRevokeMutation($id: ID!) {
    revokeTallySignIn(id: $id)
  }
`;

/** End this browser's sign-in on the server: its grant is deleted. */
async function revokeCurrentSignIn(environment: Environment) {
  const data = await fetchQuery<AuthenticatedSessionCurrentSignInQuery>(
    environment,
    currentSignInQuery,
    {},
    { fetchPolicy: "network-only" },
  ).toPromise();
  const id = data?.tallyViewer.signIns.find((s) => s.isCurrent)?.id;
  if (!id) return;
  await new Promise<void>((resolve, reject) => {
    commitMutation<AuthenticatedSessionRevokeMutation>(environment, {
      mutation: revokeMutation,
      variables: { id },
      onCompleted: () => resolve(),
      onError: reject,
    });
  });
}

type Status =
  | { kind: "signedIn" }
  | { kind: "signingOut" }
  /** `fresh`: never signed in here, so go straight to sign-in. */
  | { kind: "signedOut"; reason: "fresh" | "expired" | "elsewhere" };

/**
 * The member area's sign-in gate, as toolbox's: it decides what to render rather
 * than redirecting within the app. Signed out, it sends the browser to Tally's
 * sign-in page (or, if a sign-in just ended, says so first). Signed in, it provides
 * what every `/app` page needs: the Relay environment, an error boundary, the
 * signed-in member (`useViewer`) and `useSignOut`.
 */
export default function AuthenticatedSession({
  children,
}: {
  children: ReactNode;
}) {
  const [status, setStatus] = useState<Status>(() =>
    getSession()
      ? { kind: "signedIn" }
      : { kind: "signedOut", reason: "fresh" },
  );
  // One per page load: signing out leaves the page, so it never outlives a member.
  const [environment] = useState(() =>
    createMemberEnvironment(() =>
      setStatus({ kind: "signedOut", reason: "expired" }),
    ),
  );

  useEffect(
    () =>
      onSignedOutElsewhere(() =>
        setStatus({ kind: "signedOut", reason: "elsewhere" }),
      ),
    [],
  );

  async function signOut() {
    setStatus({ kind: "signingOut" });
    try {
      await revokeCurrentSignIn(environment);
    } catch (error) {
      // Signed out here regardless; the grant lapses on its own.
      console.warn("Couldn't revoke this sign-in", error);
    }
    clearSession();
    window.location.assign("/");
  }

  if (status.kind === "signingOut") return <LoadingIndicator />;
  if (status.kind === "signedOut") {
    return status.reason === "fresh" ? (
      <GoToSignIn />
    ) : (
      <SignedOut reason={status.reason} />
    );
  }

  return (
    <RelayEnvironmentProvider environment={environment}>
      <RelayErrorBoundary canRetry>
        <Suspense fallback={<LoadingIndicator />}>
          <ViewerProvider>
            <SignOutContext value={signOut}>{children}</SignOutContext>
          </ViewerProvider>
        </Suspense>
      </RelayErrorBoundary>
    </RelayEnvironmentProvider>
  );
}

/** The page asked for, to come back to after signing in. */
function useReturnTo(): string {
  const { pathname, search, hash } = useLocation();
  return `${pathname}${search}${hash}`;
}

function GoToSignIn() {
  const returnTo = useReturnTo();
  useEffect(() => {
    void startSignIn(returnTo);
  }, [returnTo]);
  return <LoadingIndicator />;
}

function SignedOut({ reason }: { reason: "expired" | "elsewhere" }) {
  const returnTo = useReturnTo();
  return (
    <Panel>
      <PanelBox>
        <PanelTitle>You're signed out</PanelTitle>
        <PanelIntro>
          {reason === "elsewhere"
            ? "You signed out of Tally in another tab."
            : "Your sign-in has ended. Sign in again to carry on."}
        </PanelIntro>
        <Button
          size="panel"
          className="w-full"
          onClick={() => void startSignIn(returnTo)}
        >
          Sign in
        </Button>
      </PanelBox>
    </Panel>
  );
}
