import { useRef, useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { useParams, useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import NotFound from "../NotFound";
import type { MeetingScreen_meeting$key } from "./__generated__/MeetingScreen_meeting.graphql";
import type { sessionMeetingQuery } from "./__generated__/sessionMeetingQuery.graphql";
import AddPanel from "./AddPanel";
import AgendaRail from "./AgendaRail";
import { MeetingContext, type MeetingTools } from "./MeetingContext";
import { BackBubble, MeetingControls } from "./MeetingHeader";
import Message from "./Message";
import { moved } from "./order";
import { PhotoStream } from "./PhotoViewer";
import {
  toggleFullScreen,
  useMessage,
  usePolling,
  useShortcuts,
  useUnsavedWarning,
} from "./screen";
import { errorText, meetingQuery, MeetingSession } from "./session";
import { outlineButton } from "./styles";
import { topicTitle } from "./textState";
import TopicView from "./TopicView";
import { upload } from "./uploads";

/**
 * A meeting being presented: the agenda down the side, the topic being talked about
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
        status
        ...MeetingHeader_meeting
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
  const { title, items, status } = meeting;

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
        <BackBubble />
        <div className="relative flex min-h-0 flex-1">
          <AgendaRail
            title={title}
            items={items}
            inputRef={addInput}
            onMove={move}
          />
          {/* The controls are in here so that they stay clear of the panel. */}
          <div className="relative flex min-w-0 flex-1">
            <MeetingControls
              meeting={meeting}
              otherView={{
                label: "Show as a document",
                to: `/app/u/${session.unitId}/meetings/${session.meetingId}`,
              }}
            />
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
              <div className="mx-auto flex min-h-full max-w-5xl flex-col px-10 pt-18 pb-6">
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
          </div>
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
