import { useEffect, useState } from "react";

import { getGraphQLEndpoint } from "../lib/api";
import { clientHeaders } from "../lib/clientInfo";
import { APP_STORE_URL, PLAY_STORE_OPEN, PLAY_STORE_URL } from "../lib/stores";
import { cn } from "../lib/tw";
import LoadingIndicator from "../components/LoadingIndicator";
import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelMessage,
  PanelTitle,
} from "../components/ui/Panel";
import { buttonSizes, buttonVariants } from "../components/ui/buttonStyles";

interface JoinCodePreview {
  locationName: string;
  instanceName: string;
  joinInstructions: string | null;
  expiresAt: number;
}

async function fetchPreview(token: string): Promise<JoinCodePreview | null> {
  const response = await fetch(getGraphQLEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...clientHeaders() },
    body: JSON.stringify({
      query: `
        query LocationJoinCode($token: String!) {
          locationJoinCode(token: $token) {
            locationName
            instanceName
            joinInstructions
            expiresAt
          }
        }
      `,
      variables: { token },
    }),
  });
  const reply = (await response.json()) as {
    data?: { locationJoinCode: JoinCodePreview | null };
    errors?: { message: string }[];
  };
  if (reply.errors?.length || !reply.data) {
    throw new Error(reply.errors?.[0]?.message ?? "Something went wrong");
  }
  return reply.data.locationJoinCode;
}

/** How long is left, in words: "12 minutes", "45 seconds". `null` once it is up. */
function timeLeft(expiresAt: number, now: number): string | null {
  const seconds = Math.ceil(expiresAt - now / 1000);
  if (seconds <= 0) return null;
  if (seconds < 60) return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

function InstallLinks() {
  const link = cn(
    "inline-block no-underline",
    buttonVariants.secondary,
    buttonSizes.panel,
  );
  return (
    <div className="mb-6 flex flex-wrap gap-3">
      <a className={link} href={APP_STORE_URL}>
        App Store
      </a>
      {PLAY_STORE_OPEN ? (
        <a className={link} href={PLAY_STORE_URL}>
          Google Play
        </a>
      ) : (
        <span
          aria-disabled="true"
          className={cn(link, "cursor-not-allowed opacity-50")}
        >
          Google Play (coming soon)
        </span>
      )}
    </div>
  );
}

/**
 * What a join QR code shows when it is scanned with a phone's camera and the app isn't
 * installed (or didn't open), at `/join`: the token is in the fragment, as for an invite.
 * With the app, the link opens it instead. The page says how long the code lasts, where
 * to get the app and how to sign in, and links on to the app.
 */
export default function TallyJoin() {
  const [token] = useState(() => window.location.hash.slice(1));
  // `undefined` while loading; `null` for a code that doesn't resolve.
  const [preview, setPreview] = useState<JoinCodePreview | null | undefined>(
    token ? undefined : null,
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!token) return;
    fetchPreview(token)
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [token]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (preview === undefined) return <LoadingIndicator />;

  if (preview === null) {
    return (
      <Panel>
        <PanelBox>
          <PanelTitle>This link isn't valid</PanelTitle>
          <PanelIntro>
            This join link has expired or isn't right. Ask your unit's admin to
            show the code again. If you don't have Tally yet, you can get it
            here.
          </PanelIntro>
          <InstallLinks />
        </PanelBox>
      </Panel>
    );
  }

  const left = timeLeft(preview.expiresAt, now);
  return (
    <Panel>
      <PanelBox>
        <PanelTitle>Join {preview.locationName} on Tally</PanelTitle>
        <PanelIntro>{preview.instanceName}</PanelIntro>
        {left ? (
          <PanelMessage variant="warning">
            This code is valid for another {left}.
          </PanelMessage>
        ) : (
          <PanelMessage>
            This code has expired. Ask the unit's admin to show it again.
          </PanelMessage>
        )}
        <PanelIntro>1. Get the Tally app if you don't have it yet.</PanelIntro>
        <InstallLinks />
        <PanelIntro>
          2.{" "}
          {preview.joinInstructions ??
            `Sign in with the email address you use for ${preview.instanceName}.`}
        </PanelIntro>
        <PanelIntro>3. Open the invitation in Tally.</PanelIntro>
        <a
          className={cn(
            "inline-block w-full text-center no-underline",
            buttonVariants.primary,
            buttonSizes.panel,
          )}
          href={`tally://join?token=${encodeURIComponent(token)}`}
        >
          Open in Tally
        </a>
      </PanelBox>
    </Panel>
  );
}
