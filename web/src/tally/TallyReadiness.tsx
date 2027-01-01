import { useLocation, useParams } from "react-router";

import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelTitle,
} from "../components/ui/Panel";
import { buttonSizes, buttonVariants } from "../components/ui/buttonStyles";
import { APP_STORE_URL, PLAY_STORE_URL } from "../lib/stores";
import { cn } from "../lib/tw";

/**
 * What the QR code on a vehicle shows when the app isn't installed, or is too old to open
 * it, at `/readiness/<type>?id=<call sign>`. With the app, the link opens it instead.
 */
export default function TallyReadiness() {
  const { classId = "" } = useParams();
  const { search } = useLocation();
  const identifier = new URLSearchParams(search).get("id");
  const store = cn(
    "inline-block no-underline",
    buttonVariants.secondary,
    buttonSizes.panel,
  );
  return (
    <Panel>
      <PanelBox>
        <PanelTitle>
          {identifier ? `Check ${identifier}` : "Readiness check"}
        </PanelTitle>
        <PanelIntro>
          Readiness checks are done in the Tally app, on your phone.
        </PanelIntro>
        <PanelIntro>
          1. Get the Tally app, or update it if you have it already.
        </PanelIntro>
        <div className="mb-6 flex flex-wrap gap-3">
          <a className={store} href={APP_STORE_URL}>
            App Store
          </a>
          <a className={store} href={PLAY_STORE_URL}>
            Google Play
          </a>
        </div>
        <PanelIntro>
          2. Sign in, then scan the code again or open the check here.
        </PanelIntro>
        <a
          className={cn(
            "inline-block w-full text-center no-underline",
            buttonVariants.primary,
            buttonSizes.panel,
          )}
          href={`tally://readiness/${encodeURIComponent(classId)}${search}`}
        >
          Open in Tally
        </a>
      </PanelBox>
    </Panel>
  );
}
