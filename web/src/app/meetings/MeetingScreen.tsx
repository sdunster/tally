import { useEffect, useRef, useState } from "react";
import {
  fetchQuery,
  graphql,
  useFragment,
  useRelayEnvironment,
} from "react-relay";
import { Link, useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import NotFound from "../NotFound";
import type { MeetingScreen_meeting$key } from "./__generated__/MeetingScreen_meeting.graphql";
import type { MeetingScreenFinishMutation } from "./__generated__/MeetingScreenFinishMutation.graphql";
import type { MeetingScreenMinutesQuery } from "./__generated__/MeetingScreenMinutesQuery.graphql";
import type { MeetingScreenStartMutation } from "./__generated__/MeetingScreenStartMutation.graphql";
import type { sessionMeetingQuery } from "./__generated__/sessionMeetingQuery.graphql";
import AddPanel from "./AddPanel";
import AgendaRail from "./AgendaRail";
import HeaderMenu, { MenuItem } from "./HeaderMenu";
import { MeetingContext, type MeetingTools } from "./MeetingContext";
import { moved } from "./order";
import { PhotoStream } from "./PhotoViewer";
import { errorText, meetingQuery, MeetingSession } from "./session";
import { outlineButton, primaryButton } from "./styles";
import { elapsedText, nowSeconds, whenText } from "./time";
import { topicTitle } from "./textState";
import TopicView from "./TopicView";
import { upload } from "./uploads";

const POLL_MS = 10_000;

/**
 * A meeting on the big screen: the agenda down the side, the topic being talked about
 * large beside it, and a panel for adding things that stays shut until asked for. Run by
 * one person at a laptop while a room reads along, so the text comes first and the
 * controls stay quiet.
 */
export default function MeetingScreen() {
  const { unitId = "", meetingId = "" } = useParams();
  const { locations } = useViewer();
  const environment = useRelayEnvironment();
  const [session] = useState(
    () => new MeetingSession(environment, meetingId, unitId),
  );
  const { meeting } = useRetryableLazyLoadQuery<sessionMeetingQuery>(
    meetingQuery,
    { id: meetingId },
    { fetchPolicy: "store-and-network" },
  );
  if (!meeting || !locations.some((l) => l.id === unitId)) return <NotFound />;
  return <Screen session={session} meeting={meeting} />;
}

function Screen({
  session,
  meeting: meetingKey,
}: {
  session: MeetingSession;
  meeting: MeetingScreen_meeting$key;
}) {
  const meeting = useFragment(
    graphql`
      fragment MeetingScreen_meeting on Meeting {
        title
        startsAt
        startedAt
        finishedAt
        status
        version
        items {
          id
          text
          ...AgendaRail_item
          ...TopicView_item
          ...AddPanel_item
        }
      }
    `,
    meetingKey,
  );
  const { items, status } = meeting;

  // The topic is in the URL, so reloading the page comes back to it.
  const [params, setParams] = useSearchParams();
  const wanted = params.get("topic");
  const found = items.findIndex((i) => i.id === wanted);
  const index = found >= 0 ? found : 0;
  const topic = items.at(index) ?? null;
  const topicId = topic?.id ?? null;

  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [photos, setPhotos] = useState(false);
  const [message, say] = useMessage();
  const [dropping, setDropping] = useState(false);
  const addInput = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLElement>(null);

  const showTopic = (id: string) => {
    setEditing(false);
    setParams({ topic: id }, { replace: true });
    main.current?.scrollTo({ top: 0 });
  };
  const run: MeetingTools["run"] = async (change) => {
    try {
      await change();
      return true;
    } catch (error) {
      say(errorText(error));
      return false;
    }
  };
  const move = (itemIds: string[]) => void run(() => session.reorder(itemIds));
  const tools: MeetingTools = {
    session,
    topicId,
    showTopic,
    openPhotos: () => setPhotos(true),
    say,
    run,
  };

  const addFiles = async (files: readonly File[]) => {
    let target = topicId;
    for (const file of files) {
      say(`Uploading ${file.name}…`);
      await run(async () => {
        const { field, id, name } = await upload(session, file);
        if (target) {
          await session.link(target, field, [id]);
        } else {
          target = await session.addTopic(name, { [field]: [id] });
          showTopic(target);
        }
        say(`Added ${name}.`);
      });
    }
  };

  usePolling(session, status !== "FINISHED");
  useUnsavedWarning(session);
  useShortcuts({
    ArrowDown: () => items[index + 1] && showTopic(items[index + 1].id),
    ArrowUp: () => items[index - 1] && showTopic(items[index - 1].id),
    "Alt+ArrowDown": () => reorderBy(1),
    "Alt+ArrowUp": () => reorderBy(-1),
    n: () => addInput.current?.focus(),
    e: () => topicId && setEditing(true),
    a: () => setAdding((on) => !on),
    p: () => setPhotos(true),
    f: toggleFullScreen,
  });
  const reorderBy = (step: 1 | -1) => {
    const ids = items.map((i) => i.id);
    const next = moved(ids, index, index + step);
    if (next !== ids) move(next);
  };

  const next = items.at(index + 1);

  return (
    <MeetingContext value={tools}>
      <div className="relative flex h-dvh flex-col bg-surface text-ink">
        <Header
          session={session}
          tools={tools}
          title={meeting.title}
          status={status}
          version={meeting.version}
          startsAt={meeting.startsAt}
          startedAt={meeting.startedAt ?? null}
          finishedAt={meeting.finishedAt ?? null}
        />
        <div className="relative flex min-h-0 flex-1">
          <AgendaRail items={items} inputRef={addInput} onMove={move} />
          <main
            ref={main}
            className="relative min-w-0 flex-1 overflow-y-auto"
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setDropping(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                setDropping(false);
            }}
            onDrop={(e) => {
              setDropping(false);
              if (e.dataTransfer.files.length === 0) return;
              e.preventDefault();
              void addFiles([...e.dataTransfer.files]);
            }}
          >
            <div className="mx-auto flex min-h-full max-w-5xl flex-col px-10 py-6">
              {topic ? (
                <TopicView
                  key={topic.id}
                  item={topic}
                  number={index + 1}
                  count={items.length}
                  editing={editing}
                  onEdit={setEditing}
                  onDelete={() =>
                    void run(async () => {
                      const neighbour = items[index + 1] ?? items[index - 1];
                      await session.deleteTopic(topic.id);
                      if (neighbour) showTopic(neighbour.id);
                    })
                  }
                />
              ) : (
                <div className="m-auto text-center">
                  <p className="text-3xl">Nothing on the agenda yet</p>
                  <p className="text-xl text-ink-muted">
                    Type a topic at the bottom left, or add what's coming up.
                  </p>
                </div>
              )}
              <div className="mt-auto flex items-center gap-4 pt-8">
                {!adding && (
                  <button
                    type="button"
                    title="Add to this topic (A)"
                    onClick={() => setAdding(true)}
                    className={`${outlineButton} px-4 py-2 text-lg`}
                  >
                    + Add
                  </button>
                )}
                {next && (
                  <button
                    type="button"
                    title="Next topic (down arrow)"
                    onClick={() => showTopic(next.id)}
                    className="ml-auto min-w-0 cursor-pointer truncate rounded-lg px-4 py-2 text-lg text-ink-muted hover:bg-surface-raised hover:text-ink"
                  >
                    Next: {topicTitle(next.text, [], index + 2)} ›
                  </button>
                )}
              </div>
            </div>
            {dropping && (
              <div className="pointer-events-none absolute inset-4 flex items-center justify-center rounded-3xl border-4 border-dashed border-navy bg-surface/90 text-3xl">
                Drop a PDF or picture to add it to this topic
              </div>
            )}
          </main>
          {adding && (
            <AddPanel
              item={topic}
              topicName={topic && topicTitle(topic.text, [], index + 1)}
              onFiles={(files) => void addFiles(files)}
              onClose={() => setAdding(false)}
            />
          )}
        </div>
        {photos && <PhotoStream onClose={() => setPhotos(false)} />}
        <Message text={message} />
      </div>
    </MeetingContext>
  );
}

const bar =
  "cursor-pointer rounded-full border border-white/60 px-3 py-1 hover:bg-white/15";

function Header({
  session,
  tools: { run, say, openPhotos },
  title,
  status,
  version,
  startsAt,
  startedAt,
  finishedAt,
}: {
  session: MeetingSession;
  tools: MeetingTools;
  title: string;
  status: string;
  version: number;
  startsAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}) {
  const now = useNow();
  const [size, setSize] = useTextSize();
  const [busy, setBusy] = useState(false);
  const variables = { id: session.meetingId, expectedVersion: version };

  const act = async (change: () => Promise<unknown>) => {
    setBusy(true);
    await run(change);
    setBusy(false);
  };
  const start = () =>
    act(() =>
      session.mutate<MeetingScreenStartMutation>(
        graphql`
          mutation MeetingScreenStartMutation(
            $id: ID!
            $expectedVersion: Int!
          ) {
            startMeeting(id: $id, expectedVersion: $expectedVersion) {
              ...MeetingScreen_meeting
            }
          }
        `,
        variables,
      ),
    );
  const finish = () =>
    act(async () => {
      await session.mutate<MeetingScreenFinishMutation>(
        graphql`
          mutation MeetingScreenFinishMutation(
            $id: ID!
            $expectedVersion: Int!
          ) {
            finishMeeting(id: $id, expectedVersion: $expectedVersion) {
              ...MeetingScreen_meeting
            }
          }
        `,
        variables,
      );
      say("Meeting finished. Copy the minutes from the menu.");
    });
  const copyMinutes = () =>
    act(async () => {
      const reading = fetchQuery<MeetingScreenMinutesQuery>(
        session.environment,
        graphql`
          query MeetingScreenMinutesQuery($id: ID!) {
            meeting(id: $id) {
              minutes
            }
          }
        `,
        { id: session.meetingId },
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((data) => {
          if (!data?.meeting) throw new Error("The minutes couldn't be read.");
          return new Blob([data.meeting.minutes], { type: "text/plain" });
        });
      // Safari only lets a click write to the clipboard straight away, so it is given
      // the minutes to wait for rather than written to once they are read.
      await Promise.all([
        reading,
        navigator.clipboard.write([
          new ClipboardItem({ "text/plain": reading }),
        ]),
      ]);
      say("Minutes copied.");
    });

  const when =
    startedAt === null
      ? whenText(startsAt)
      : finishedAt === null
        ? `Started ${elapsedText(startedAt, now)} ago`
        : `Finished after ${elapsedText(startedAt, finishedAt)}`;

  return (
    <header className="flex items-center gap-4 bg-brand px-5 py-2 text-white">
      <Link
        to={`/app/u/${session.unitId}/meetings`}
        aria-label="All meetings"
        className="text-2xl/none text-white no-underline"
      >
        ‹
      </Link>
      <h2 className="m-0 min-w-0 truncate text-xl font-bold">{title}</h2>
      <span className="whitespace-nowrap max-md:hidden">{when}</span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {status === "PLANNED" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void start()}
            className={`${primaryButton} rounded-full py-1 dark:bg-white`}
          >
            Start meeting
          </button>
        )}
        {status === "IN_PROGRESS" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void finish()}
            className={bar}
          >
            Finish
          </button>
        )}
        <button
          type="button"
          title="Unit photos (P)"
          onClick={openPhotos}
          className={bar}
        >
          Photos
        </button>
        <button
          type="button"
          title="Full screen (F)"
          onClick={toggleFullScreen}
          className={cn(bar, "max-md:hidden")}
        >
          Full screen
        </button>
        <HeaderMenu className={bar}>
          <div className="flex items-center gap-2 px-2">
            <span className="flex-1">Text size</span>
            <button
              type="button"
              aria-label="Smaller text"
              className={outlineButton}
              onClick={() => setSize(size - 1)}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Larger text"
              className={outlineButton}
              onClick={() => setSize(size + 1)}
            >
              +
            </button>
          </div>
          <MenuItem onClick={() => void copyMinutes()}>Copy minutes</MenuItem>
          {status === "FINISHED" && (
            <MenuItem onClick={() => void start()}>Reopen meeting</MenuItem>
          )}
        </HeaderMenu>
      </div>
    </header>
  );
}

/** In a popover, so it shows over an open dialog, which is where changes are made. */
function Message({ text }: { text: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    // Shown again each time, to come above a dialog opened since.
    if (el.matches(":popover-open")) el.hidePopover();
    if (text) el.showPopover();
  }, [text]);
  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className="inset-x-0 top-auto bottom-6 mx-auto w-fit max-w-[80vw] rounded-full border-0 bg-neutral-900 px-6 py-2.5 text-lg text-white shadow-xl dark:bg-neutral-100 dark:text-neutral-900"
    >
      {text}
    </div>
  );
}

function useMessage(): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  return [message?.text ?? null, (text) => setMessage({ text })];
}

/** People add to the agenda from their phones, so read it again now and then. */
function usePolling(session: MeetingSession, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "visible") session.refresh();
    };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      session.stopReading();
    };
  }, [session, enabled]);
}

/** Closing the tab with notes that haven't saved asks first. */
function useUnsavedWarning(session: MeetingSession) {
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (session.drafts.size > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [session]);
}

function useNow(): number {
  const [now, setNow] = useState(() => nowSeconds());
  useEffect(() => {
    const timer = setInterval(() => setNow(nowSeconds()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const TEXT_SIZE_KEY = "tally:meeting-text-size";

/** Text size in steps, kept on this computer: what suits depends on the room. */
function useTextSize(): [number, (size: number) => void] {
  const [size, setSize] = useState(
    () => Number(localStorage.getItem(TEXT_SIZE_KEY)) || 0,
  );
  useEffect(() => {
    // Everything here is sized in rem, so this scales the whole screen together.
    const root = document.documentElement;
    root.style.fontSize = `${100 + size * 12.5}%`;
    return () => {
      root.style.fontSize = "";
    };
  }, [size]);
  return [
    size,
    (next) => {
      const bounded = Math.min(8, Math.max(-2, next));
      localStorage.setItem(TEXT_SIZE_KEY, String(bounded));
      setSize(bounded);
    },
  ];
}

function toggleFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

/** Single keys, while nothing is being typed in and no dialog is open. */
function useShortcuts(shortcuts: Record<string, () => unknown>) {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      if ((e.target as Element).closest("input, textarea, select")) return;
      if (document.querySelector("dialog[open]")) return;
      const shortcut = latest.current[(e.altKey ? "Alt+" : "") + e.key];
      if (!shortcut) return;
      e.preventDefault();
      shortcut();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
