import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import LoadingIndicator from "../components/LoadingIndicator";
import { Button } from "../components/ui/Button";
import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelTitle,
} from "../components/ui/Panel";
import { SignInCallbackError, finishSignIn, startSignIn } from "../lib/oauth";

/**
 * `/app/callback`, where Tally's sign-in page sends the browser back with an
 * authorization code. Swaps it for tokens and goes on to the page first asked for.
 */
export default function SignInCallback() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    finishSignIn(search).then(
      (returnTo) => {
        if (!cancelled) navigate(returnTo, { replace: true });
      },
      (e: unknown) => {
        if (cancelled) return;
        console.warn("Sign-in callback failed", e);
        setError(
          e instanceof SignInCallbackError
            ? e.message
            : "Something went wrong finishing your sign-in.",
        );
      },
    );
    return () => {
      cancelled = true;
    };
  }, [search, navigate]);

  if (!error) return <LoadingIndicator />;

  return (
    <Panel>
      <PanelBox>
        <PanelTitle>Couldn't sign you in</PanelTitle>
        <PanelIntro>{error}</PanelIntro>
        <Button
          size="panel"
          className="w-full"
          onClick={() => void startSignIn("/app")}
        >
          Try again
        </Button>
      </PanelBox>
    </Panel>
  );
}
