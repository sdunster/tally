import { useEffect, useRef, useState, type ReactNode } from "react";
import { graphql } from "react-relay";

import { Popover } from "../../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../../components/useRetryableLazyLoadQuery";
import { resolveApiUrl } from "../../../lib/api";
import { cn } from "../../../lib/tw";
import { byDay, type UpcomingItem } from "../comingUp";
import EventForm from "../EventForm";
import { useMeeting } from "../MeetingContext";
import { matches, partyNames } from "../parties";
import ReservationForm from "../ReservationForm";
import StatusPill from "../StatusPill";
import { field, outlineButton, primaryButton, quietButton } from "../styles";
import TaskForm from "../TaskForm";
import { addDays, dateToDay, dayTitle, dayToDate, nowSeconds } from "../time";
import { ACCEPT } from "../uploads";
import type { AttachDialogCalendarQuery } from "./__generated__/AttachDialogCalendarQuery.graphql";
import type { AttachDialogCreateTaskMutation } from "./__generated__/AttachDialogCreateTaskMutation.graphql";
import type { AttachDialogDocumentsQuery } from "./__generated__/AttachDialogDocumentsQuery.graphql";
import type { AttachDialogEquipmentQuery } from "./__generated__/AttachDialogEquipmentQuery.graphql";
import type { AttachDialogOnCallQuery } from "./__generated__/AttachDialogOnCallQuery.graphql";
import type { AttachDialogPhotosQuery } from "./__generated__/AttachDialogPhotosQuery.graphql";
import type { AttachDialogReservationsQuery } from "./__generated__/AttachDialogReservationsQuery.graphql";
import type { AttachDialogTasksQuery } from "./__generated__/AttachDialogTasksQuery.graphql";
import {
  attachmentKey,
  kindInfo,
  KINDS,
  type Attachment,
  type Kind,
} from "./attachments";
import KindIcon from "./KindIcon";

interface Props {
  /** What is on the bullet already, as `attachmentKey`s. */
  attached: ReadonlySet<string>;
  onPick: (picked: Attachment[]) => void;
  onFiles: (files: File[]) => void;
}

/** Choose what kind of thing to attach, then one or more of them. */
export default function AttachDialog({
  kind: initial,
  anchor,
  onClose,
  ...props
}: Props & { kind: Kind | null; anchor: string; onClose: () => void }) {
  const [kind, setKind] = useState(initial);
  return (
    <Popover
      anchor={anchor}
      title={kind ? `Add ${kindInfo(kind).plural.toLowerCase()}` : "Add"}
      onClose={onClose}
    >
      {kind === null ? (
        <Kinds onChoose={setKind} />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setKind(null)}
            className={`${quietButton} -mt-2 mb-2 -ml-3`}
          >
            ‹ Add something else
          </button>
          <Things key={kind} kind={kind} {...props} />
        </>
      )}
    </Popover>
  );
}

function Kinds({ onChoose }: { onChoose: (kind: Kind) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // After the dialog has put the focus where it would otherwise go.
    const frame = requestAnimationFrame(() =>
      ref.current?.querySelector("button")?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      ref={ref}
      className="grid grid-cols-2 gap-2"
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[
          e.key
        ];
        if (!by) return;
        e.preventDefault();
        const buttons = [...e.currentTarget.querySelectorAll("button")];
        const at = buttons.indexOf(e.target as HTMLButtonElement);
        buttons[at + by]?.focus();
      }}
    >
      {KINDS.map((k) => (
        <button
          key={k.kind}
          type="button"
          onClick={() => onChoose(k.kind)}
          className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2 text-left hover:border-navy hover:bg-surface-raised"
        >
          <KindIcon kind={k.kind} />
          {k.plural}
        </button>
      ))}
    </div>
  );
}

function Things({ kind, ...props }: Props & { kind: Kind }) {
  switch (kind) {
    case "task":
      return <Tasks {...props} />;
    case "event":
      return <Events {...props} />;
    case "reservation":
      return <Reservations {...props} />;
    case "oncall":
      return <OnCalls {...props} />;
    case "equipment":
      return <Equipment {...props} />;
    case "document":
      return <Documents {...props} />;
    case "photo":
      return <Photos {...props} />;
  }
}

interface Option extends Attachment {
  readonly detail?: string;
  readonly aside?: ReactNode;
  /** A heading, shown over the first of those that share it. */
  readonly group?: string;
  /** A picture to show instead of the name. */
  readonly thumb?: string | null;
}

/**
 * A list to tick, narrowed by typing. Enter adds what is ticked, and the row the arrow
 * keys or typing have marked; Shift+Enter ticks that row and carries on.
 */
function Picklist({
  options,
  attached,
  onPick,
  empty,
  actions,
  after,
  onCreate,
}: Pick<Props, "attached" | "onPick"> & {
  options: readonly Option[];
  empty: string;
  /** Buttons beside the search. */
  actions?: ReactNode;
  after?: ReactNode;
  /** Make a new one called what was typed. */
  onCreate?: (name: string) => Promise<Attachment | null>;
}) {
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<readonly Option[]>([]);
  const [marked, setMarked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const grid = options.some((o) => o.thumb !== undefined);
  const typed = query.trim().replace(/\s+/g, " ");
  const find = (text: string) =>
    options.filter((o) =>
      matches(`${o.name} ${o.detail ?? ""} ${o.group ?? ""}`, text),
    );
  const shown = find(query);
  const CREATE = "create";
  const keysOf = (list: readonly Option[], text: string) => [
    ...list.map(attachmentKey).filter((k) => !attached.has(k)),
    ...(onCreate && text.trim() ? [CREATE] : []),
  ];
  const keys = keysOf(shown, query);
  const isTicked = (key: string) =>
    ticked.some((o) => attachmentKey(o) === key);
  const toggle = (option: Option) => {
    const key = attachmentKey(option);
    setTicked(
      isTicked(key)
        ? ticked.filter((o) => attachmentKey(o) !== key)
        : [...ticked, option],
    );
    setMarked(null);
  };

  useEffect(() => {
    list.current
      ?.querySelector("[data-marked]")
      ?.scrollIntoView({ block: "nearest" });
  }, [marked]);

  const create = async () => {
    if (!onCreate || busy) return;
    setBusy(true);
    const made = await onCreate(typed);
    if (made) onPick([...ticked, made]);
    else setBusy(false);
  };
  const add = () => {
    if (marked === CREATE) return void create();
    const extra = shown.find(
      (o) => attachmentKey(o) === marked && !isTicked(attachmentKey(o)),
    );
    const picked = extra ? [...ticked, extra] : ticked;
    if (picked.length > 0)
      onPick(
        picked.map(({ kind, field, id, name }) => ({ kind, field, id, name })),
      );
  };

  return (
    <div
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        // Not from a form opened over this.
        if (
          (e.target as Element).closest("dialog") !==
          e.currentTarget.closest("dialog")
        )
          return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const at = marked === null ? -1 : keys.indexOf(marked);
          const next = e.key === "ArrowDown" ? at + 1 : at - 1;
          setMarked(keys[Math.max(0, Math.min(keys.length - 1, next))] ?? null);
        } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          const option = shown.find((o) => attachmentKey(o) === marked);
          if (e.shiftKey && option) toggle(option);
          else if (!e.shiftKey) add();
        }
      }}
    >
      <div className="mb-3 flex items-center gap-2">
        {!grid && (
          <input
            autoFocus
            className={field}
            placeholder={onCreate ? "Search, or type a new one" : "Search"}
            aria-label="Search"
            value={query}
            maxLength={200}
            onChange={(e) => {
              const text = e.target.value;
              setQuery(text);
              setMarked(
                text.trim() ? (keysOf(find(text), text)[0] ?? null) : null,
              );
            }}
          />
        )}
        {actions}
      </div>
      {shown.length === 0 && !(onCreate && typed) && (
        <p className="my-6 text-center text-ink-muted">
          {typed ? "Nothing matches." : empty}
        </p>
      )}
      <ul
        ref={list}
        className={cn(
          "m-0 max-h-[min(20rem,30dvh)] list-none overflow-y-auto p-0",
          grid && "grid grid-cols-4 gap-2",
        )}
      >
        {shown.map((o, i) => {
          const key = attachmentKey(o);
          const on = isTicked(key);
          const there = attached.has(key);
          const mark = marked === key;
          return (
            <li key={key} data-marked={mark || undefined}>
              {o.group && o.group !== shown[i - 1]?.group && (
                <h3 className="m-0 mt-3 text-sm font-semibold text-ink-muted">
                  {o.group}
                </h3>
              )}
              <button
                type="button"
                role="checkbox"
                aria-checked={on || there}
                aria-label={
                  o.thumb !== undefined ? `Photo ${i + 1}` : undefined
                }
                disabled={there}
                onClick={() => toggle(o)}
                className={cn(
                  "relative cursor-pointer rounded-lg text-left hover:bg-surface-raised disabled:cursor-default disabled:opacity-60",
                  grid
                    ? "block aspect-square w-full overflow-hidden border-2 border-transparent bg-surface-sunken p-0 hover:border-navy"
                    : "flex w-full items-center gap-3 px-2 py-2",
                  mark && "bg-surface-sunken",
                  grid && on && "border-navy",
                )}
              >
                {o.thumb && (
                  <img
                    src={resolveApiUrl(o.thumb)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded border-2 border-line-strong bg-surface text-xs/none",
                    grid && "absolute top-1 right-1",
                    (on || there) && "border-confirm bg-confirm text-white",
                  )}
                >
                  {(on || there) && "✓"}
                </span>
                {!grid && (
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-break-word">{o.name}</span>
                    {(o.detail || there) && (
                      <span className="block text-sm text-ink-muted">
                        {there ? "Already here" : o.detail}
                      </span>
                    )}
                  </span>
                )}
                {o.aside}
              </button>
            </li>
          );
        })}
        {onCreate && typed && (
          <li data-marked={marked === CREATE || undefined}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void create()}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-navy hover:bg-surface-raised",
                marked === CREATE && "bg-surface-sunken",
              )}
            >
              <span className="w-5 text-center text-xl/none">+</span>
              New: “{typed}”
            </button>
          </li>
        )}
      </ul>
      {after}
      <div className="mt-4 flex items-center gap-4">
        <span className="min-w-0 flex-1 text-sm text-ink-muted">
          {!grid && "Enter adds. Shift+Enter ticks and carries on."}
        </span>
        <button
          type="button"
          disabled={ticked.length === 0 || busy}
          onClick={() =>
            onPick(
              ticked.map(({ kind, field, id, name }) => ({
                kind,
                field,
                id,
                name,
              })),
            )
          }
          className={primaryButton}
        >
          {ticked.length > 0 ? `Add ${ticked.length}` : "Add"}
        </button>
      </div>
    </div>
  );
}

function NewButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${outlineButton} shrink-0`}
    >
      New…
    </button>
  );
}

const fresh = { fetchPolicy: "store-and-network" } as const;

function Tasks(props: Props) {
  const { session, run } = useMeeting();
  const [creating, setCreating] = useState(false);
  const { tallyLocation } = useRetryableLazyLoadQuery<AttachDialogTasksQuery>(
    graphql`
      query AttachDialogTasksQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          due: tasks(view: DUE) {
            id
            title
            dueDate
            overdue
            assigneeParties {
              kind
              name
            }
          }
          scheduled: tasks(view: SCHEDULED) {
            id
            title
            dueDate
            overdue
            assigneeParties {
              kind
              name
            }
          }
        }
      }
    `,
    { unitId: session.unitId },
    fresh,
  );
  const task = (id: string, name: string): Attachment => ({
    kind: "task",
    field: "taskIds",
    id,
    name,
  });
  const create = async (title: string) => {
    let made: Attachment | null = null;
    await run(async () => {
      const { createTask } =
        await session.mutate<AttachDialogCreateTaskMutation>(
          graphql`
            mutation AttachDialogCreateTaskMutation(
              $unitId: ID!
              $title: String!
            ) {
              createTask(locationId: $unitId, title: $title) {
                id
              }
            }
          `,
          { unitId: session.unitId, title },
        );
      made = task(createTask.id, title);
    });
    return made;
  };
  return (
    <>
      <Picklist
        {...props}
        options={[...tallyLocation.due, ...tallyLocation.scheduled].map(
          (t) => ({
            ...task(t.id, t.title),
            detail: [
              t.dueDate &&
                `${t.overdue ? "Overdue, " : "Due "}${dayTitle(t.dueDate)}`,
              partyNames(t.assigneeParties),
            ]
              .filter(Boolean)
              .join(", "),
          }),
        )}
        empty="No open tasks."
        onCreate={create}
        actions={<NewButton onClick={() => setCreating(true)} />}
      />
      {creating && (
        <TaskForm
          onSaved={(id, title) => props.onPick([task(id, title)])}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

/** Days beyond any date, for a list with no end. */
const FOREVER = "9999-12-31";

/**
 * Things with a time as options, soonest first under the day each is on. One that
 * repeats is there once, at its next time: the whole of it is what gets attached.
 */
function chronological(
  items: readonly UpcomingItem[],
  last: string,
  toOption: (item: UpcomingItem) => Attachment,
): Option[] {
  const seen = new Set<string>();
  return byDay(items, last).flatMap((day) =>
    day.items
      .filter((i) => !seen.has(i.id) && seen.add(i.id))
      .map((i) => ({
        ...toOption(i),
        detail: [i.when, i.detail].filter(Boolean).join(", "),
        group: day.title,
      })),
  );
}

const WEEKS = 4;
const MAX_WEEKS = 52;

function Events(props: Props) {
  const { session } = useMeeting();
  const [creating, setCreating] = useState(false);
  const [weeks, setWeeks] = useState(WEEKS);
  // Fixed when opened: a window that moved with the clock would never stop loading.
  const [from] = useState(() => nowSeconds());
  const last = addDays(dateToDay(new Date(from * 1000)), weeks * 7);
  const { tallyLocation } =
    useRetryableLazyLoadQuery<AttachDialogCalendarQuery>(
      // The times are read by byDay.
      /* eslint-disable relay/unused-fields */
      graphql`
        query AttachDialogCalendarQuery($unitId: ID!, $from: Int!, $to: Int!) {
          tallyLocation(id: $unitId) {
            calendarEvents(from: $from, to: $to) {
              startTime
              endTime
              startDate
              endDate
              event {
                id
                title
                repeat
                calendar {
                  name
                }
              }
            }
          }
        }
      `,
      /* eslint-enable relay/unused-fields */
      {
        unitId: session.unitId,
        from,
        to: nowSeconds(dayToDate(addDays(last, 1))),
      },
      fresh,
    );
  const event = (id: string, name: string): Attachment => ({
    kind: "event",
    field: "calendarEventIds",
    id,
    name,
  });
  const options = chronological(
    tallyLocation.calendarEvents.map((o) => ({
      ...o,
      kind: "event",
      id: o.event.id,
      title: o.event.title,
      detail: [
        o.event.calendar?.name,
        o.event.repeat === "WEEKLY" && "every week",
        o.event.repeat === "DAILY" && "every day",
      ]
        .filter(Boolean)
        .join(", "),
    })),
    last,
    (i) => event(i.id, i.title),
  );
  return (
    <>
      <Picklist
        {...props}
        options={options}
        empty={`Nothing in the next ${weeks} weeks.`}
        actions={<NewButton onClick={() => setCreating(true)} />}
        after={
          weeks < MAX_WEEKS && (
            <button
              type="button"
              onClick={() => setWeeks(weeks === WEEKS ? 12 : MAX_WEEKS)}
              className="mt-2 cursor-pointer text-navy underline"
            >
              Look further ahead
            </button>
          )
        }
      />
      {creating && (
        <EventForm
          onSaved={(id, title) => props.onPick([event(id, title)])}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

function Reservations(props: Props) {
  const { session } = useMeeting();
  const [creating, setCreating] = useState(false);
  const [from] = useState(() => nowSeconds());
  const { tallyLocation } =
    useRetryableLazyLoadQuery<AttachDialogReservationsQuery>(
      graphql`
        query AttachDialogReservationsQuery($unitId: ID!, $from: Int!) {
          tallyLocation(id: $unitId) {
            equipmentReservations(endingAfter: $from) {
              id
              startTime
              endTime
              reservedFor
              equipment {
                name
              }
            }
          }
        }
      `,
      { unitId: session.unitId, from },
      fresh,
    );
  const reservation = (id: string, name: string): Attachment => ({
    kind: "reservation",
    field: "reservationIds",
    id,
    name,
  });
  const options = chronological(
    tallyLocation.equipmentReservations.map((r) => ({
      kind: "reservation",
      id: r.id,
      title: r.equipment.map((e) => e.name).join(", ") || "Deleted equipment",
      detail: r.reservedFor ? `for ${r.reservedFor}` : "",
      startTime: r.startTime,
      endTime: r.endTime,
    })),
    FOREVER,
    (i) => reservation(i.id, i.title),
  );
  return (
    <>
      <Picklist
        {...props}
        options={options}
        empty="Nothing is reserved."
        actions={<NewButton onClick={() => setCreating(true)} />}
      />
      {creating && (
        <ReservationForm
          onSaved={(id, name) => props.onPick([reservation(id, name)])}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

function OnCalls(props: Props) {
  const { session } = useMeeting();
  const { tallyLocation } = useRetryableLazyLoadQuery<AttachDialogOnCallQuery>(
    graphql`
      query AttachDialogOnCallQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          onCallRoles {
            id
            name
            primaryParty {
              name
            }
          }
        }
      }
    `,
    { unitId: session.unitId },
    fresh,
  );
  return (
    <Picklist
      {...props}
      options={tallyLocation.onCallRoles.map((r) => ({
        kind: "oncall",
        field: "onCallRoleIds",
        id: r.id,
        name: r.name,
        detail: r.primaryParty?.name ?? "Nobody on call",
      }))}
      empty="No on-call roles."
    />
  );
}

function Equipment(props: Props) {
  const { session } = useMeeting();
  const { tallyLocation } =
    useRetryableLazyLoadQuery<AttachDialogEquipmentQuery>(
      graphql`
        query AttachDialogEquipmentQuery($unitId: ID!) {
          tallyLocation(id: $unitId) {
            equipment {
              id
              name
              status
            }
          }
        }
      `,
      { unitId: session.unitId },
      fresh,
    );
  // What needs talking about first: anything not in service.
  const well = (status: string) => (status === "IN_SERVICE" ? 1 : 0);
  return (
    <Picklist
      {...props}
      options={[...tallyLocation.equipment]
        .sort(
          (a, b) =>
            well(a.status) - well(b.status) || a.name.localeCompare(b.name),
        )
        .map((e) => ({
          kind: "equipment",
          field: "equipmentIds",
          id: e.id,
          name: e.name,
          aside: <StatusPill status={e.status} />,
        }))}
      empty="No equipment."
    />
  );
}

function Upload({ onFiles }: Pick<Props, "onFiles">) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={`${outlineButton} shrink-0`}
        onClick={() => input.current?.click()}
      >
        Upload…
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => onFiles([...(e.target.files ?? [])])}
      />
    </>
  );
}

function Documents(props: Props) {
  const { session } = useMeeting();
  const data = useRetryableLazyLoadQuery<AttachDialogDocumentsQuery>(
    graphql`
      query AttachDialogDocumentsQuery($unitId: ID!) {
        notesRetired
        documents(locationId: $unitId) {
          id
          title
          kind
        }
        tallyLocation(id: $unitId) {
          notes {
            id
            title
          }
        }
      }
    `,
    { unitId: session.unitId },
    fresh,
  );
  const options: Option[] = [
    ...data.documents.map((d) => ({
      kind: "document" as const,
      field: "documentIds" as const,
      id: d.id,
      name: d.title,
      detail: d.kind === "PDF" ? "PDF" : "Document",
    })),
    ...(data.notesRetired ? [] : data.tallyLocation.notes).map((n) => ({
      kind: "document" as const,
      field: "noteIds" as const,
      id: n.id,
      name: n.title,
      detail: "Note",
    })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Picklist
      {...props}
      options={options}
      empty="No documents or notes."
      actions={<Upload onFiles={props.onFiles} />}
    />
  );
}

function Photos(props: Props) {
  const { session } = useMeeting();
  const { tallyLocation } = useRetryableLazyLoadQuery<AttachDialogPhotosQuery>(
    graphql`
      query AttachDialogPhotosQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          photos(first: 60) {
            nodes {
              asset {
                id
                thumbUrl: url(variant: THUMB)
              }
            }
          }
        }
      }
    `,
    { unitId: session.unitId },
    fresh,
  );
  return (
    <Picklist
      {...props}
      options={tallyLocation.photos.nodes.map(({ asset }) => ({
        kind: "photo",
        field: "photoAssetIds",
        id: asset.id,
        name: "Photo",
        thumb: asset.thumbUrl ?? null,
      }))}
      empty="No photos in the last 30 days."
      actions={<Upload onFiles={props.onFiles} />}
    />
  );
}
