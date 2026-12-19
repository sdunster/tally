import type { ReactNode } from "react";

import { useSignOut } from "../auth/useSignOut";
import { useViewer } from "../auth/useViewer";
import { Button } from "../components/ui/Button";
import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelTitle,
} from "../components/ui/Panel";
import { APP_STORE_URL, PLAY_STORE_URL } from "../lib/stores";

/**
 * Fully signed in means in a unit, as in the app. Joining or making one happens in
 * the app (its onboarding), which the web doesn't repeat.
 */
export default function RequireUnit({ children }: { children: ReactNode }) {
  const { locations, userEmail } = useViewer();
  const signOut = useSignOut();
  if (locations.length > 0) return children;

  return (
    <Panel>
      <PanelBox>
        <PanelTitle>You're not in a unit yet</PanelTitle>
        <PanelIntro>
          You're signed in as <strong>{userEmail}</strong>, but Tally on the web
          is for members of a unit. Join or create one in the Tally app, from
          the{" "}
          <a href={APP_STORE_URL} className="text-navy underline">
            App Store
          </a>{" "}
          or{" "}
          <a href={PLAY_STORE_URL} className="text-navy underline">
            Google Play
          </a>
          , then come back.
        </PanelIntro>
        <div className="flex flex-col gap-3">
          <Button
            size="panel"
            className="w-full"
            onClick={() => window.location.reload()}
          >
            I've joined a unit
          </Button>
          <Button
            size="panel"
            variant="secondary"
            className="w-full"
            onClick={signOut}
          >
            Sign out
          </Button>
        </div>
      </PanelBox>
    </Panel>
  );
}
