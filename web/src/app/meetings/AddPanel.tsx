import { Suspense, useRef, useState, type ReactNode } from "react";
import { graphql, useFragment } from "react-relay";

import LoadingIndicator from "../../components/LoadingIndicator";
import RelayErrorBoundary from "../../components/RelayErrorBoundary";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { resolveApiUrl } from "../../lib/api";
import { cn } from "../../lib/tw";
import type { AddPanel_item$key } from "./__generated__/AddPanel_item.graphql";
import type { AddPanelComingUpQuery } from "./__generated__/AddPanelComingUpQuery.graphql";
import type { AddPanelDocumentsQuery } from "./__generated__/AddPanelDocumentsQuery.graphql";
import type { AddPanelEquipmentQuery } from "./__generated__/AddPanelEquipmentQuery.graphql";
import type { AddPanelOnCallQuery } from "./__generated__/AddPanelOnCallQuery.graphql";
import type { AddPanelPhotosQuery } from "./__generated__/AddPanelPhotosQuery.graphql";
import type { AddPanelTasksQuery } from "./__generated__/AddPanelTasksQuery.graphql";
import { byDay, fieldOf, linksOf, type UpcomingItem } from "./comingUp";
import EventForm from "./EventForm";
import { LINK_FIELDS, type LinkField } from "./links";
import { useAdd, useMeeting, type Add } from "./MeetingContext";
import { matches, partyNames } from "./parties";
import ReservationForm from "./ReservationForm";
import StatusPill from "./StatusPill";
import { field, outlineButton } from "./styles";
import TaskForm from "./TaskForm";
import { addDays, dateToDay, dayTitle, dayToDate, nowSeconds } from "./time";
import { ACCEPT } from "./uploads";

const TABS = [
  { key: "upcoming", label: "Coming up" },
  { key: "tasks", label: "Tasks" },
  { key: "oncall", label: "On call" },
  { key: "equipment", label: "Equipment" },
  { key: "photos", label: "Photos" },
  { key: "documents", label: "Documents" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

interface TabProps {
  query: string;
  add: Add;
  isLinked: (field: LinkField, id: string) => boolean;
  /** Bumped to read the lists again, after something new is made. */
  fetchKey: number;
  onChanged: () => void;
  onFiles: (files: readonly File[]) => void;
}

/**
 * Everything that can go on the agenda, beside it. Picking a row links it from the topic
 * on show; "New topic" gives each its own instead.
 */
export default function AddPanel({
  item: itemKey,
  topicName,
  onFiles,
  onClose,
}: {
  item: AddPanel_item$key | null;
  topicName: string | null;
  onFiles: (files: readonly File[]) => void;
  onClose: () => void;
}) {
  const item = useFragment(
    // Read by name from LINK_FIELDS, which the rule can't see.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment AddPanel_item on AgendaItem {
        taskIds
        equipmentIds
        onCallRoleIds
        calendarEventIds
        reservationIds
        photoAssetIds
        noteIds
        documentIds
      }
    `,
    /* eslint-enable relay/unused-fields */
    itemKey,
  );
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [query, setQuery] = useState("");
  const [asNew, setAsNew] = useState(false);
  const [fetchKey, setFetchKey] = useState(0);
  const newTopic = asNew || topicName === null;
  const add = useAdd(newTopic);

  const linked = new Set(
    newTopic || !item
      ? []
      : LINK_FIELDS.flatMap((f) => item[f].map((id) => `${f}:${id}`)),
  );
  const props: TabProps = {
    query,
    add,
    isLinked: (f, id) => linked.has(`${f}:${id}`),
    fetchKey,
    onChanged: () => setFetchKey((k) => k + 1),
    onFiles,
  };

  return (
    <aside
      aria-label="Add to the agenda"
      className="flex w-104 max-w-full shrink-0 flex-col border-l border-line bg-surface max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-10 max-lg:shadow-2xl"
    >
      <div className="flex flex-col gap-3 border-b border-line-faint p-4">
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Add to"
            className="flex min-w-0 flex-1 rounded-lg border border-line p-0.5"
          >
            {[false, true].map((value) => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={newTopic === value}
                disabled={!value && topicName === null}
                onClick={() => setAsNew(value)}
                className={cn(
                  "min-w-0 flex-1 cursor-pointer truncate rounded-md px-3 py-1 text-ink-muted disabled:cursor-default disabled:opacity-50",
                  newTopic === value &&
                    "bg-surface-sunken font-semibold text-ink",
                )}
              >
                {value ? "New topic" : "This topic"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="size-9 shrink-0 cursor-pointer rounded-full text-2xl/none text-ink-muted hover:bg-surface-raised"
          >
            ×
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-ink-muted hover:bg-surface-raised",
                tab === t.key &&
                  "bg-navy text-white hover:bg-navy dark:text-neutral-900",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab !== "photos" && (
          <input
            className={field}
            placeholder="Search"
            aria-label="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <RelayErrorBoundary canRetry resetKey={tab}>
          <Suspense fallback={<LoadingIndicator />}>
            {tab === "upcoming" && <ComingUp {...props} />}
            {tab === "tasks" && <Tasks {...props} />}
            {tab === "oncall" && <OnCall {...props} />}
            {tab === "equipment" && <Equipment {...props} />}
            {tab === "photos" && <Photos {...props} />}
            {tab === "documents" && <Documents {...props} />}
          </Suspense>
        </RelayErrorBoundary>
      </div>
    </aside>
  );
}

/** One thing to add, ticked once it is on the topic. */
function Row({
  title,
  detail,
  aside,
  linked,
  onAdd,
}: {
  title: string;
  detail?: ReactNode;
  aside?: ReactNode;
  linked: boolean;
  onAdd: () => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <li>
      <button
        type="button"
        disabled={linked || busy}
        onClick={async () => {
          setBusy(true);
          await onAdd();
          setBusy(false);
        }}
        className="group flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-raised disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-lg/none text-ink-muted group-enabled:group-hover:border-navy group-enabled:group-hover:text-navy",
            linked && "border-confirm bg-confirm text-sm text-white",
          )}
        >
          {linked ? "✓" : "+"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block">{title}</span>
          {detail && (
            <span className="block text-sm text-ink-muted">{detail}</span>
          )}
        </span>
        {aside}
      </button>
    </li>
  );
}

const list = "m-0 flex list-none flex-col p-0";

function Empty({ children }: { children: ReactNode }) {
  return <p className="my-6 text-center text-ink-muted">{children}</p>;
}

const listOptions = (fetchKey: number) =>
  ({ fetchPolicy: "store-and-network", fetchKey }) as const;

const SPANS = [7, 14] as const;

function ComingUp({ query, add, isLinked, fetchKey, onChanged }: TabProps) {
  const { session, run, showTopic, say } = useMeeting();
  const [days, setDays] = useState<(typeof SPANS)[number]>(7);
  const [creating, setCreating] = useState<"event" | "reservation" | null>(
    null,
  );
  // Fixed when opened: a window that moved with the clock would never stop loading.
  const [from] = useState(() => nowSeconds());
  const last = addDays(dateToDay(new Date(from * 1000)), days);
  const to = nowSeconds(dayToDate(addDays(last, 1)));
  const { tallyLocation } = useRetryableLazyLoadQuery<AddPanelComingUpQuery>(
    graphql`
      query AddPanelComingUpQuery($unitId: ID!, $from: Int!, $to: Int!) {
        tallyLocation(id: $unitId) {
          calendarEvents(from: $from, to: $to) {
            startTime
            endTime
            startDate
            endDate
            event {
              id
              title
              calendar {
                name
              }
            }
          }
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
    { unitId: session.unitId, from, to },
    listOptions(fetchKey),
  );

  const items: UpcomingItem[] = [
    ...tallyLocation.calendarEvents.map((o) => ({
      kind: "event" as const,
      id: o.event.id,
      title: o.event.title,
      detail: o.event.calendar?.name ?? "Event",
      startTime: o.startTime,
      endTime: o.endTime,
      startDate: o.startDate,
      endDate: o.endDate,
    })),
    ...tallyLocation.equipmentReservations.map((r) => ({
      kind: "reservation" as const,
      id: r.id,
      title: r.equipment.map((e) => e.name).join(", ") || "Deleted equipment",
      detail: `Reserved for ${r.reservedFor || "someone since removed"}`,
      startTime: r.startTime,
      endTime: r.endTime,
    })),
  ];
  const groups = byDay(
    items.filter((i) => matches(`${i.title} ${i.detail}`, query)),
    last,
  );
  const { links, left } = linksOf(groups);

  const addAll = () =>
    run(async () => {
      showTopic(
        await session.addTopic(
          days === 7
            ? "Coming up this week"
            : "Coming up in the next two weeks",
          links,
        ),
      );
      if (left > 0)
        say(`Added as a topic. ${left} more didn't fit: add them to another.`);
    });

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={outlineButton}
          onClick={() => setCreating("event")}
        >
          New event
        </button>
        <button
          type="button"
          className={outlineButton}
          onClick={() => setCreating("reservation")}
        >
          New reservation
        </button>
      </div>
      <div className="mb-3 flex items-center gap-4">
        {SPANS.map((span) => (
          <label key={span} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="span"
              checked={days === span}
              onChange={() => setDays(span)}
            />
            {span === 7 ? "1 week" : "2 weeks"}
          </label>
        ))}
        {groups.length > 0 && (
          <button
            type="button"
            className="ml-auto cursor-pointer text-navy underline"
            onClick={() => void addAll()}
          >
            Add all as a topic
          </button>
        )}
      </div>
      {groups.length === 0 && (
        <Empty>{query ? "Nothing matches." : "Nothing is coming up."}</Empty>
      )}
      {groups.map((group) => (
        <section key={group.title} className="mb-4">
          <h3 className="m-0 text-sm font-semibold text-ink-muted">
            {group.title}
          </h3>
          <ul className={list}>
            {group.items.map((i) => (
              <Row
                key={`${i.kind}:${i.id}:${i.startTime ?? i.startDate}`}
                title={i.title}
                detail={`${i.when}, ${i.detail}`}
                linked={isLinked(fieldOf(i), i.id)}
                onAdd={() => add(fieldOf(i), i.id, i.title)}
              />
            ))}
          </ul>
        </section>
      ))}
      {creating === "event" && (
        <EventForm
          onSaved={(id, title) => {
            onChanged();
            void add("calendarEventIds", id, title);
          }}
          onClose={() => setCreating(null)}
        />
      )}
      {creating === "reservation" && (
        <ReservationForm
          onSaved={(id, name) => {
            onChanged();
            void add("reservationIds", id, `Reservation: ${name}`);
          }}
          onClose={() => setCreating(null)}
        />
      )}
    </>
  );
}

function Tasks({ query, add, isLinked, fetchKey, onChanged }: TabProps) {
  const { session } = useMeeting();
  const [creating, setCreating] = useState(false);
  const { tallyLocation } = useRetryableLazyLoadQuery<AddPanelTasksQuery>(
    graphql`
      query AddPanelTasksQuery($unitId: ID!) {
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
    listOptions(fetchKey),
  );
  const tasks = [...tallyLocation.due, ...tallyLocation.scheduled].filter((t) =>
    matches(`${t.title} ${partyNames(t.assigneeParties)}`, query),
  );
  return (
    <>
      <button
        type="button"
        className={`${outlineButton} mb-3`}
        onClick={() => setCreating(true)}
      >
        New task
      </button>
      {tasks.length === 0 && <Empty>No open tasks.</Empty>}
      <ul className={list}>
        {tasks.map((t) => (
          <Row
            key={t.id}
            title={t.title}
            detail={[
              t.dueDate &&
                `${t.overdue ? "Overdue, " : "Due "}${dayTitle(t.dueDate)}`,
              partyNames(t.assigneeParties),
            ]
              .filter(Boolean)
              .join(", ")}
            linked={isLinked("taskIds", t.id)}
            onAdd={() => add("taskIds", t.id, t.title)}
          />
        ))}
      </ul>
      {creating && (
        <TaskForm
          onSaved={(id, title) => {
            onChanged();
            void add("taskIds", id, title);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

function OnCall({ query, add, isLinked, fetchKey }: TabProps) {
  const { session, run, showTopic } = useMeeting();
  const { tallyLocation } = useRetryableLazyLoadQuery<AddPanelOnCallQuery>(
    graphql`
      query AddPanelOnCallQuery($unitId: ID!) {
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
    listOptions(fetchKey),
  );
  const roles = tallyLocation.onCallRoles.filter((r) =>
    matches(`${r.name} ${r.primaryParty?.name ?? ""}`, query),
  );
  if (roles.length === 0) return <Empty>No on-call roles.</Empty>;
  return (
    <>
      {roles.length > 1 && (
        <button
          type="button"
          className="mb-2 cursor-pointer text-navy underline"
          onClick={() =>
            void run(async () =>
              showTopic(
                await session.addTopic("On call", {
                  onCallRoleIds: roles.slice(0, 10).map((r) => r.id),
                }),
              ),
            )
          }
        >
          Add all as a topic
        </button>
      )}
      <ul className={list}>
        {roles.map((r) => (
          <Row
            key={r.id}
            title={r.name}
            detail={r.primaryParty?.name ?? "Nobody on call"}
            linked={isLinked("onCallRoleIds", r.id)}
            onAdd={() => add("onCallRoleIds", r.id, r.name)}
          />
        ))}
      </ul>
    </>
  );
}

function Equipment({ query, add, isLinked, fetchKey }: TabProps) {
  const { session } = useMeeting();
  const { tallyLocation } = useRetryableLazyLoadQuery<AddPanelEquipmentQuery>(
    graphql`
      query AddPanelEquipmentQuery($unitId: ID!) {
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
    listOptions(fetchKey),
  );
  // What needs talking about first: anything not in service.
  const wellFirst = (status: string) => (status === "IN_SERVICE" ? 1 : 0);
  const equipment = tallyLocation.equipment
    .filter((e) => matches(e.name, query))
    .sort(
      (a, b) =>
        wellFirst(a.status) - wellFirst(b.status) ||
        a.name.localeCompare(b.name),
    );
  if (equipment.length === 0) return <Empty>No equipment found.</Empty>;
  return (
    <ul className={list}>
      {equipment.map((e) => (
        <Row
          key={e.id}
          title={e.name}
          aside={<StatusPill status={e.status} />}
          linked={isLinked("equipmentIds", e.id)}
          onAdd={() => add("equipmentIds", e.id, e.name)}
        />
      ))}
    </ul>
  );
}

function Upload({ onFiles }: { onFiles: TabProps["onFiles"] }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={outlineButton}
        onClick={() => input.current?.click()}
      >
        Upload a file
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}

function Photos({ add, isLinked, fetchKey, onFiles }: TabProps) {
  const { session, openPhotos } = useMeeting();
  const { tallyLocation } = useRetryableLazyLoadQuery<AddPanelPhotosQuery>(
    graphql`
      query AddPanelPhotosQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          photos(first: 30) {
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
    listOptions(fetchKey),
  );
  const photos = tallyLocation.photos.nodes;
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {photos.length > 0 && (
          <button type="button" className={outlineButton} onClick={openPhotos}>
            View full screen
          </button>
        )}
        <Upload onFiles={onFiles} />
      </div>
      {photos.length === 0 && <Empty>No photos in the last 30 days.</Empty>}
      <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
        {photos.map(({ asset }, i) => {
          const linked = isLinked("photoAssetIds", asset.id);
          return (
            <li key={asset.id}>
              <button
                type="button"
                disabled={linked}
                aria-label={`Add photo ${i + 1}`}
                onClick={() => void add("photoAssetIds", asset.id, "Photos")}
                className="relative block aspect-square w-full cursor-pointer overflow-hidden rounded-lg border-2 border-transparent bg-surface-sunken p-0 hover:border-navy disabled:cursor-default"
              >
                {asset.thumbUrl && (
                  <img
                    src={resolveApiUrl(asset.thumbUrl)}
                    alt=""
                    loading="lazy"
                    className={cn(
                      "size-full object-cover",
                      linked && "opacity-50",
                    )}
                  />
                )}
                {linked && (
                  <span className="absolute top-1 right-1 size-6 rounded-full bg-confirm text-white">
                    ✓
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Documents({ query, add, isLinked, fetchKey, onFiles }: TabProps) {
  const { session } = useMeeting();
  const data = useRetryableLazyLoadQuery<AddPanelDocumentsQuery>(
    graphql`
      query AddPanelDocumentsQuery($unitId: ID!) {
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
    listOptions(fetchKey),
  );
  const rows = [
    ...data.documents.map((d) => ({
      field: "documentIds" as const,
      id: d.id,
      title: d.title,
      detail: d.kind === "PDF" ? "PDF" : "Document",
    })),
    ...(data.notesRetired ? [] : data.tallyLocation.notes).map((n) => ({
      field: "noteIds" as const,
      id: n.id,
      title: n.title,
      detail: "Note",
    })),
  ]
    .filter((r) => matches(r.title, query))
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <>
      <div className="mb-3">
        <Upload onFiles={onFiles} />
      </div>
      {rows.length === 0 && <Empty>No documents or notes found.</Empty>}
      <ul className={list}>
        {rows.map((r) => (
          <Row
            key={`${r.field}:${r.id}`}
            title={r.title}
            detail={r.detail}
            linked={isLinked(r.field, r.id)}
            onAdd={() => add(r.field, r.id, r.title)}
          />
        ))}
      </ul>
    </>
  );
}
