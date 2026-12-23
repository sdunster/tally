import { useEffect, useRef, useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { useParams } from "react-router";

import { useViewer } from "../../../auth/useViewer";
import { useRetryableLazyLoadQuery } from "../../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../../lib/relayErrors";
import NotFound from "../../NotFound";
import type { sessionMeetingQuery } from "../__generated__/sessionMeetingQuery.graphql";
import { MAX_LINKS, type LinkField } from "../links";
import { MeetingContext, type MeetingTools } from "../MeetingContext";
import { BackBubble, MeetingControls } from "../MeetingHeader";
import Message from "../Message";
import { moved, placed } from "../order";
import { presenterInput, type Party } from "../parties";
import { PhotoStream } from "../PhotoViewer";
import {
  toggleFullScreen,
  useMessage,
  usePolling,
  useShortcuts,
  useUnsavedWarning,
} from "../screen";
import { meetingQuery, MeetingSession, type TopicPatch } from "../session";
import { outlineButton } from "../styles";
import { meetingText } from "../time";
import { upload } from "../uploads";
import type { MeetingDoc_meeting$key } from "./__generated__/MeetingDoc_meeting.graphql";
import {
  attachmentKey,
  linkIds,
  textFor,
  type Attachment,
} from "./attachments";
import Bullet from "./Bullet";
import {
  DocContext,
  GAP,
  NEW,
  type DocTools,
  type Drag,
  type DropTarget,
  type Moving,
  type Place,
} from "./DocContext";
import NewBullet, { type Draft } from "./NewBullet";
import { usePeople } from "./people";

/**
 * A meeting as a document: its items are a list of bullets to write in, each with whose
 * it is after it and what is attached under it. People can
 * add to it from their phones too.
 */
export default function MeetingDoc() {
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
  return <Doc session={session} meeting={meeting} />;
}

/**
 * Where a run of new bullets goes: each after the last, starting after a given one, or
 * at the end. Moves on as they are added.
 */
interface Run {
  after: string | null;
}

/** A bullet being added, or (`failed`) that couldn't be. */
interface Pending {
  key: number;
  draft: Draft;
  run: Run;
  after: string | null;
  failed: boolean;
}

function Doc({
  session,
  meeting: meetingKey,
}: {
  session: MeetingSession;
  meeting: MeetingDoc_meeting$key;
}) {
  const meeting = useFragment(
    // The times are read by meetingText.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment MeetingDoc_meeting on Meeting {
        title
        description
        startsAt
        startedAt
        finishedAt
        status
        ...MeetingHeader_meeting
        items {
          id
          ...Bullet_item
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    meetingKey,
  );
  const { items, status } = meeting;
  const ids = items.map((i) => i.id);
  const { name } = useViewer();
  // What is added beforehand is usually to be raised by whoever adds it; during the
  // meeting it is one person writing down what everyone says.
  const defaultOwner: Party | null =
    status === "PLANNED" ? { kind: "MEMBER", name } : null;

  const [active, setActive] = useState<Place | null>(null);
  const [gap, setGap] = useState<{ run: Run; after: string } | null>(null);
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOverState] = useState<DropTarget | null>(null);
  const [moving, setMoving] = useState<readonly Moving[]>([]);
  const [photos, setPhotos] = useState(false);
  const [message, say] = useMessage();
  const people = usePeople(session);

  /** New bullets are added one at a time, so they stay in the order typed. */
  const adding = useRef<Promise<unknown>>(Promise.resolve());
  const lastKey = useRef(0);
  /** The text given to bullets named after what was put on them, until it is changed. */
  const autoNames = useRef(new Map<string, string>());

  const activate = (place: Place | null) => {
    setActive(place);
    if (place !== GAP) setGap(null);
  };
  useLeaveOnClickAway(active, (place) => {
    setActive((now) => (now === place ? null : now));
    if (place === GAP) setGap(null);
  });

  const run: MeetingTools["run"] = async (change) => {
    try {
      await change();
      return true;
    } catch (error) {
      say(errorText(error));
      return false;
    }
  };

  const create = ({ text, owner, attachments }: Draft, run: Run) => {
    const turn = adding.current.then(async () => {
      const auto = text ? null : textFor(attachments);
      const id = await session.addTopic(auto ?? text, linkIds(attachments), {
        after: run.after,
        presenter: presenterInput(owner),
      });
      if (auto !== null) autoNames.current.set(id, auto);
      const { after } = run;
      if (after !== null) {
        run.after = id;
        setPending((list) =>
          list.map((p) => (p.run === run ? { ...p, after: id } : p)),
        );
        setGap((g) => (g?.run === run ? { run, after: id } : g));
      }
      return id;
    });
    adding.current = turn.catch(() => {});
    return turn;
  };

  /** Add a bullet, showing it meanwhile. One that fails stays, to try again. */
  const add = async (draft: Draft, run: Run) => {
    const key = ++lastKey.current;
    const draftKey = `pending:${key}`;
    session.drafts.set(draftKey, draft.text);
    setPending((list) => [
      ...list,
      { key, draft, run, after: run.after, failed: false },
    ]);
    try {
      const id = await create(draft, run);
      setPending((list) => list.filter((p) => p.key !== key));
      session.drafts.delete(draftKey);
      return id;
    } catch (error) {
      say(`That item hasn't been added: ${errorText(error)}`);
      setPending((list) =>
        list.map((p) =>
          p.key === key ? { ...p, after: null, failed: true } : p,
        ),
      );
      return null;
    }
  };
  const discard = (key: number) => {
    session.drafts.delete(`pending:${key}`);
    setPending((list) => list.filter((p) => p.key !== key));
  };

  const runFor = (place: Place): Run =>
    place === GAP && gap ? gap.run : { after: null };

  const onAdd = async (place: Place, draft: Draft, goOn: boolean) => {
    const id = await add(draft, runFor(place));
    // Not if they have started typing the next one.
    if (!goOn || !id || session.drafts.has(place)) return;
    setActive((now) => (now === place ? id : now));
    if (place === GAP) setGap(null);
  };

  /** The change of text that keeps a bullet named after what is on it. */
  const renamed = (
    id: string,
    text: string,
    all: readonly Attachment[],
  ): TopicPatch => {
    const auto = autoNames.current.get(id);
    if (auto !== text || session.drafts.has(id) || all.length === 0) return {};
    const next = textFor(all);
    autoNames.current.set(id, next);
    return { text: next };
  };

  const attachTo = (
    id: string,
    all: readonly Attachment[],
    added: readonly Attachment[],
  ) =>
    session.updateTopic(id, (topic) => {
      const patch: Partial<Record<LinkField, string[]>> = {};
      for (const [field, ids] of Object.entries(linkIds(added)) as [
        LinkField,
        string[],
      ][]) {
        const extra = ids.filter((i) => !topic[field].includes(i));
        if (extra.length === 0) continue;
        patch[field] = [...topic[field], ...extra];
        if (patch[field].length > MAX_LINKS)
          throw new Error(
            `An item can have at most ${MAX_LINKS} of each thing.`,
          );
      }
      if (Object.keys(patch).length === 0) return null;
      const had = new Set(all.map(attachmentKey));
      const now = [...all, ...added.filter((a) => !had.has(attachmentKey(a)))];
      return { ...patch, ...renamed(id, topic.text, now) };
    });

  const detachFrom = (
    id: string,
    all: readonly Attachment[],
    item: Attachment,
  ) => {
    const left = all.filter((a) => attachmentKey(a) !== attachmentKey(item));
    const text = session.drafts.get(id) ?? session.readTopic(id)?.text ?? "";
    // The API keeps no item with nothing in it.
    if (!text.trim() && left.length === 0) return session.deleteTopic(id);
    return session.updateTopic(id, (topic) =>
      topic[item.field].includes(item.id)
        ? {
            [item.field]: topic[item.field].filter((i) => i !== item.id),
            ...renamed(id, topic.text, left),
          }
        : null,
    );
  };

  const uploadAll = async (files: readonly File[]) => {
    const uploaded: Attachment[] = [];
    for (const file of files) {
      say(`Uploading ${file.name}…`);
      await run(async () => {
        const { field, id, name } = await upload(session, file);
        const kind = field === "photoAssetIds" ? "photo" : "document";
        uploaded.push({ kind, field, id, name });
        say(`Added ${name}.`);
      });
    }
    return uploaded;
  };

  const movePill = async (
    { item, from, all: source }: Extract<Drag, { type: "pill" }>,
    to: Place,
    all: readonly Attachment[],
  ) => {
    const move = { item, from, to };
    setMoving((list) => [...list, move]);
    // Put on the one before it is taken off the other, so it is never on neither.
    await run(async () => {
      if (to === NEW || to === GAP)
        await create(
          { text: "", owner: defaultOwner, attachments: [item] },
          runFor(to),
        );
      else await attachTo(to, all, [item]);
      await detachFrom(from, source, item);
    });
    setMoving((list) => list.filter((m) => m !== move));
  };

  const tools: DocTools = {
    active,
    activate,
    step: (from, by) => {
      const order = [...ids, NEW];
      const at =
        from === GAP && gap
          ? ids.indexOf(gap.after) + (by === 1 ? 0 : 1)
          : order.indexOf(from);
      const next = order[at + by];
      if (next) activate(next);
    },
    insertAfter: (id) => {
      if (id === ids.at(-1)) return activate(NEW);
      setGap({ run: { after: id }, after: id });
      setActive(GAP);
    },
    shift: (id, by) => {
      // Moving the row in the page takes the focus from it.
      const refocus = () =>
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>(`[data-bullet="${id}"] textarea`)
            ?.focus(),
        );
      void run(async () => {
        const arranged = session.arrange((order) => {
          const at = order.indexOf(id);
          return moved(order, at, at + by);
        });
        refocus();
        await arranged;
        refocus();
      });
    },
    remove: (id, stepBack = false) => {
      if (stepBack) activate(ids[ids.indexOf(id) - 1] ?? NEW);
      else setActive((now) => (now === id ? null : now));
      void run(() => session.deleteTopic(id));
    },
    people,
    attach: (id, all, added) => run(() => attachTo(id, all, added)),
    detach: (id, all, item) => run(() => detachFrom(id, all, item)),
    uploadAll,
    drag,
    setDrag,
    over,
    setOver: (next) =>
      setOverState((now) =>
        now?.place === next?.place && now?.edge === next?.edge ? now : next,
      ),
    drop: ({ place, edge }, all) => {
      setDrag(null);
      if (drag?.type === "pill") void movePill(drag, place, all);
      if (drag?.type !== "bullet") return;
      const { id } = drag;
      void run(() =>
        session.arrange((order) =>
          place === NEW
            ? [...order.filter((i) => i !== id), id]
            : placed(order, id, place, edge === "after" ? 1 : 0),
        ),
      );
    },
    moving,
  };

  usePolling(session, status !== "FINISHED");
  useUnsavedWarning(session);
  useShortcuts({
    n: () => activate(NEW),
    p: () => setPhotos(true),
    f: toggleFullScreen,
  });

  const pendingAfter = (after: string | null) =>
    pending
      .filter((p) => p.after === after)
      .map((p) => (
        <PendingBullet
          key={`pending:${p.key}`}
          pending={p}
          onRetry={() => {
            discard(p.key);
            void add(p.draft, { after: null });
          }}
          onDiscard={() => discard(p.key)}
        />
      ));
  const newBullet = (place: typeof NEW | typeof GAP, onBack: () => void) => (
    <NewBullet
      key={place}
      place={place}
      defaultOwner={defaultOwner}
      onAdd={(draft, goOn) => void onAdd(place, draft, goOn)}
      onBack={onBack}
    />
  );

  return (
    <MeetingContext
      value={{
        session,
        topicId: active !== null && ids.includes(active) ? active : null,
        showTopic: activate,
        openPhotos: () => setPhotos(true),
        say,
        run,
      }}
    >
      <DocContext value={tools}>
        <div className="relative flex h-dvh flex-col bg-surface text-ink">
          <BackBubble />
          <MeetingControls meeting={meeting} />
          <main
            className="min-h-0 flex-1 overflow-y-auto"
            // A file dropped beside the bullets makes one, rather than opening here.
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }}
            onDrop={async (e) => {
              if (e.defaultPrevented || e.dataTransfer.files.length === 0)
                return;
              e.preventDefault();
              const attachments = await uploadAll([...e.dataTransfer.files]);
              if (attachments.length > 0)
                await add(
                  { text: "", owner: defaultOwner, attachments },
                  { after: null },
                );
            }}
          >
            <article className="mx-auto max-w-4xl px-6 pt-18 pb-[40dvh]">
              <div className="mb-6 ml-9 flex flex-wrap items-baseline gap-x-4">
                <h1 className="m-0 min-w-0 text-4xl/tight font-bold wrap-break-word text-ink-strong">
                  {meeting.title}
                </h1>
                <p className="m-0 text-lg whitespace-nowrap text-ink-muted">
                  {meetingText(meeting)}
                </p>
                {meeting.description && (
                  <p className="m-0 mt-1 basis-full text-lg wrap-break-word whitespace-pre-wrap text-ink-muted">
                    {meeting.description}
                  </p>
                )}
              </div>
              <ul className="m-0 list-none p-0 text-xl/relaxed">
                {items.flatMap((item) => [
                  <Bullet key={item.id} item={item} />,
                  ...pendingAfter(item.id),
                  ...(gap?.after === item.id
                    ? [newBullet(GAP, () => activate(gap.after))]
                    : []),
                ])}
                {pendingAfter(null)}
                {newBullet(NEW, () => {
                  const last = ids.at(-1);
                  if (last) activate(last);
                })}
              </ul>
            </article>
          </main>
          {photos && <PhotoStream onClose={() => setPhotos(false)} />}
          <Message text={message} />
        </div>
      </DocContext>
    </MeetingContext>
  );
}

function PendingBullet({
  pending: { draft, failed },
  onRetry,
  onDiscard,
}: {
  pending: Pending;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  return (
    <li className="flex rounded-lg py-1.5 pr-2">
      <span className="flex h-[1.625em] w-9 shrink-0 items-center justify-center">
        <span className="size-2 rounded-full bg-line-strong" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 wrap-break-word whitespace-pre-wrap text-ink-muted">
          {draft.text || textFor(draft.attachments)}
        </p>
        {failed && (
          <p className="m-0 mt-1 flex items-center gap-2 text-base">
            Not added yet
            <button
              type="button"
              onClick={onRetry}
              className={`${outlineButton} py-0.5`}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={onDiscard}
              className={`${outlineButton} py-0.5`}
            >
              Discard
            </button>
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * Stop writing in a bullet when something outside it is clicked. The click, not the loss
 * of focus that comes first: what is under the pointer would move before the click landed.
 */
function useLeaveOnClickAway(
  active: Place | null,
  onLeave: (place: Place) => void,
) {
  const latest = useRef(onLeave);
  useEffect(() => {
    latest.current = onLeave;
  });
  useEffect(() => {
    if (active === null) return;
    const onClick = (e: globalThis.MouseEvent) => {
      const row = (e.target as Element).closest("[data-bullet]");
      if (row?.getAttribute("data-bullet") !== active) latest.current(active);
    };
    // Before React handles it, which may go on to start writing somewhere else.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [active]);
}
