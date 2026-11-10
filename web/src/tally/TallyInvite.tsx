import { useEffect, useState, type FormEvent } from "react";

import { getGraphQLEndpoint } from "../lib/api";
import { clientHeaders } from "../lib/clientInfo";
import LoadingIndicator from "../components/LoadingIndicator";
import {
  Panel,
  PanelBox,
  PanelIntro,
  PanelMessage,
  PanelTitle,
} from "../components/ui/Panel";
import { Button } from "../components/ui/Button";
import TextInput from "../components/ui/TextInput";

interface Invite {
  email: string;
  locationName: string;
  instanceName: string;
  needsName: boolean;
}

async function graphql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(getGraphQLEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...clientHeaders() },
    body: JSON.stringify({ query, variables }),
  });
  const reply = (await response.json()) as {
    data?: T;
    errors?: { message: string }[];
  };
  if (reply.errors?.length || !reply.data) {
    throw new Error(reply.errors?.[0]?.message ?? "Something went wrong");
  }
  return reply.data;
}

const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong";

/**
 * Accepting an invitation to a location, at `/invite`: the emailed link carries the
 * token in its fragment. Proving the inbox with a code is what authorises joining, and
 * someone new to the instance also enters their name.
 */
export default function TallyInvite() {
  const [token] = useState(() => window.location.hash.slice(1));
  // `undefined` while loading; `null` for a link that doesn't resolve.
  const [invite, setInvite] = useState<Invite | null | undefined>(
    token ? undefined : null,
  );
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [joined, setJoined] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    graphql<{ tallyInvite: Invite | null }>(
      `
        query TallyInvite($token: String!) {
          tallyInvite(token: $token) {
            email
            locationName
            instanceName
            needsName
          }
        }
      `,
      { token },
    )
      .then((data) => setInvite(data.tallyInvite))
      .catch((e: unknown) => {
        setInvite(null);
        setError(message(e));
      });
  }, [token]);

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      await graphql(
        `
          mutation SendCode($token: String!) {
            sendTallyInviteCode(token: $token)
          }
        `,
        { token },
      );
      setCodeSent(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function accept(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await graphql<{ acceptTallyInvite: string }>(
        `
          mutation Accept($token: String!, $code: String!, $name: String) {
            acceptTallyInvite(token: $token, code: $code, name: $name)
          }
        `,
        { token, code: code.trim(), name: name.trim() || null },
      );
      setJoined(data.acceptTallyInvite);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (invite === undefined) return <LoadingIndicator />;

  if (invite === null) {
    return (
      <Panel>
        <PanelBox>
          <PanelTitle>Invitation not found</PanelTitle>
          {error && <PanelMessage>{error}</PanelMessage>}
          <PanelIntro>
            This invitation has expired or was withdrawn. Ask whoever invited
            you to send a new one.
          </PanelIntro>
        </PanelBox>
      </Panel>
    );
  }

  if (joined) {
    return (
      <Panel>
        <PanelBox>
          <PanelTitle>You've joined {joined}</PanelTitle>
          <PanelIntro>
            Open the Tally app and sign in with {invite.email}.
          </PanelIntro>
        </PanelBox>
      </Panel>
    );
  }

  return (
    <Panel>
      <PanelBox>
        <PanelTitle>Join {invite.locationName}</PanelTitle>
        <PanelIntro>
          You've been invited to {invite.locationName} ({invite.instanceName})
          on Tally.
        </PanelIntro>
        {error && <PanelMessage>{error}</PanelMessage>}
        {!codeSent ? (
          <Button
            type="button"
            size="panel"
            variant="primary"
            className="w-full"
            disabled={busy}
            onClick={() => void sendCode()}
          >
            Email a code to {invite.email}
          </Button>
        ) : (
          <form onSubmit={(e) => void accept(e)}>
            <PanelIntro>Enter the code we sent to {invite.email}.</PanelIntro>
            {invite.needsName && (
              <TextInput
                className="mb-3 box-border block w-full p-3 text-xl"
                placeholder="Your name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
            <TextInput
              className="mb-3 box-border block w-full p-3 text-xl"
              placeholder="Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button
              type="submit"
              size="panel"
              variant="primary"
              className="w-full"
              disabled={busy || !code.trim()}
            >
              Join
            </Button>
          </form>
        )}
      </PanelBox>
    </Panel>
  );
}
