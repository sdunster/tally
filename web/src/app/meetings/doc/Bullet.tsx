import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { graphql, useFragment } from "react-relay";

import Dialog from "../../../components/ui/Dialog";
import DocumentViewer from "../DocumentViewer";
import EquipmentRow from "../EquipmentRow";
import EventRow from "../EventRow";
import { useMeeting } from "../MeetingContext";
import { partyInput, partyNames } from "../parties";
import { PhotoViewer } from "../PhotoViewer";
import ReservationRow from "../ReservationRow";
import RoleRow from "../RoleRow";
import StatusPill from "../StatusPill";
import { quietButton } from "../styles";
import TaskRow from "../TaskRow";
import TextConflict from "../TextConflict";
import { dayTitle, dayToDate, nowSeconds, timingText } from "../time";
import { useTopicText } from "../useTopicText";
import type {
  Bullet_item$data,
  Bullet_item$key,
} from "./__generated__/Bullet_item.graphql";
import {
  attachmentKey,
  kindInfo,
  nameFor,
  type Attachment,
} from "./attachments";
import BulletBody from "./BulletBody";
import BulletRow from "./BulletRow";
import { useDoc } from "./DocContext";
import Pill, { PendingPill } from "./Pill";

/** One item of the meeting: its text, whose it is and what is attached to it. */
export default function Bullet({ item: itemKey }: { item: Bullet_item$key }) {
  const item = useFragment(
    // The version and IDs are read from the store when the item is changed (see
    // session.ts), which the rule can't see.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment Bullet_item on AgendaItem {
        id
        version
        text
        taskIds
        equipmentIds
        onCallRoleIds
        calendarEventIds
        reservationIds
        photoAssetIds
        noteIds
        documentIds
        presenterParty {
          kind
          id
          name
        }
        tasks {
          id
          title
          open
          overdue
          dueDate
          assigneeParties {
            kind
            id
            name
          }
          ...TaskRow_task
        }
        equipment {
          id
          name
          status
          ...EquipmentRow_equipment
        }
        onCallRoles {
          id
          name
          primaryParty {
            name
          }
          ...RoleRow_role
        }
        calendarEvents {
          startTime
          endTime
          startDate
          endDate
          event {
            id
            title
          }
          ...EventRow_occurrence
        }
        reservations {
          id
          startTime
          endTime
          reservedFor
          equipment {
            name
          }
          ...ReservationRow_reservation
        }
        photos {
          id
          takenAt
          thumbUrl: url(variant: THUMB)
          fullUrl: url(variant: FULL)
        }
        notes {
          id
          title
        }
        documents {
          id
          title
          kind
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    itemKey,
  );
  const { id } = item;
  const { session, run, say } = useMeeting();
  const {
    active,
    attach,
    detach,
    insertAfter,
    moving,
    remove,
    shift,
    uploadAll,
  } = useDoc();
  const [opened, setOpened] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const { state, dispatch, save, status } = useTopicText(
    session,
    id,
    item.text,
    say,
    // One with nothing left in it is deleted on leaving it, not saved.
    (text) => text.trim() !== "" || session.hasLinks(id),
  );

  const shown = shownOn(item);
  const all = shown.map((s) => s.item);
  const isActive = active === id;

  const leave = useEffectEvent(() => {
    setConfirming(false);
    if (!state.text.trim() && !session.hasLinks(id)) remove(id);
    else void save();
  });
  useEffect(() => {
    if (!isActive) return;
    return () => leave();
  }, [isActive]);

  const leaving = new Set(
    moving.filter((m) => m.from === id).map((m) => attachmentKey(m.item)),
  );
  const here = new Set(all.map(attachmentKey));
  const arriving = moving.filter(
    (m) => m.to === id && !here.has(attachmentKey(m.item)),
  );
  const staying = shown.filter((s) => !leaving.has(attachmentKey(s.item)));
  const pills = staying.filter((s) => s.item.kind !== "photo");
  const photos = staying.filter((s) => s.item.kind === "photo");
  const pill = (s: Shown) => (
    <Pill
      key={attachmentKey(s.item)}
      item={s.item}
      detail={s.detail}
      thumb={s.thumb}
      done={s.done}
      from={id}
      all={all}
      onOpen={() => setOpened(attachmentKey(s.item))}
      onRemove={() => void detach(id, all, s.item)}
    />
  );

  const onFiles = async (files: File[]) => {
    const uploaded = await uploadAll(files);
    if (uploaded.length > 0) await attach(id, all, uploaded);
  };
  const open = shown.find((s) => attachmentKey(s.item) === opened);

  return (
    <BulletRow place={id} attachments={all} onFiles={onFiles}>
      <div className="min-w-0 flex-1">
        <BulletBody
          place={id}
          text={state.text}
          onText={(text) => dispatch({ type: "edit", text })}
          untitled={all.length > 0 ? nameFor(all) : "Nothing here yet"}
          owner={item.presenterParty ?? null}
          onOwner={(p) =>
            run(() =>
              session.updateTopic(id, () => ({
                presenterParty: partyInput(p),
              })),
            )
          }
          attachments={all}
          onAttach={(added) => void attach(id, all, added)}
          onFiles={onFiles}
          onEnter={() => {
            if (state.text.trim() || all.length > 0) insertAfter(id);
          }}
          onEmptyBackspace={() => {
            if (all.length === 0) remove(id, true);
          }}
          onShift={(by) => shift(id, by)}
          pills={
            shown.length + arriving.length > 0 && (
              <>
                {pills.map(pill)}
                {arriving.map((m) => (
                  <PendingPill key={attachmentKey(m.item)} item={m.item} />
                ))}
                {photos.length > 0 && pills.length + arriving.length > 0 && (
                  // Photos are taller than pills, so they start a line of their own.
                  <span className="basis-full" />
                )}
                {photos.map(pill)}
              </>
            )
          }
          tools={
            <>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (confirming ? remove(id) : setConfirming(true))}
                onBlur={() => setConfirming(false)}
                className={`${quietButton} py-1 text-base ${confirming ? "bg-red-700 text-white hover:bg-red-600 hover:text-white" : ""}`}
              >
                {confirming ? "Delete this item?" : "Delete"}
              </button>
              <span
                className="ml-auto text-sm text-ink-muted"
                aria-live="polite"
              >
                {status}
              </span>
            </>
          }
        />
        {state.conflict && <TextConflict dispatch={dispatch} />}
        {!isActive && state.failed && (
          <p className="m-0 text-sm text-ink-muted">Not saved yet</p>
        )}
      </div>
      {open?.row && (
        <Dialog
          title={kindInfo(open.item.kind).label}
          onClose={() => setOpened(null)}
        >
          <ul className="m-0 list-none p-0">{open.row()}</ul>
        </Dialog>
      )}
      {open?.item.kind === "photo" && (
        <PhotoViewer
          label="Photos"
          photos={item.photos}
          initial={item.photos.findIndex((p) => p.id === open.item.id)}
          onClose={() => setOpened(null)}
        />
      )}
      {open?.item.kind === "document" && (
        <DocumentViewer
          document={{
            id: open.item.id,
            title: open.item.name,
            kind: open.document ?? "NOTE",
          }}
          onClose={() => setOpened(null)}
        />
      )}
    </BulletRow>
  );
}

interface Shown {
  item: Attachment;
  detail?: ReactNode;
  thumb?: string | null;
  done?: boolean;
  document?: "PDF" | "DOCUMENT" | "NOTE";
  /** Everything about it, with what can be done to it. */
  row?: () => ReactNode;
}

/** What is on a bullet in the order shown: what has a time first, soonest first. */
function shownOn(item: Bullet_item$data): Shown[] {
  const topicId = item.id;
  const timed = [
    ...item.calendarEvents.map((o) => ({
      at: o.startTime ?? nowSeconds(dayToDate(o.startDate ?? "")),
      shown: {
        item: {
          kind: "event",
          field: "calendarEventIds",
          id: o.event.id,
          name: o.event.title,
        },
        detail: timingText(o),
        row: () => <EventRow occurrence={o} topicId={topicId} />,
      } satisfies Shown,
    })),
    ...item.reservations.map((r) => ({
      at: r.startTime,
      shown: {
        item: {
          kind: "reservation",
          field: "reservationIds",
          id: r.id,
          name:
            r.equipment.map((e) => e.name).join(", ") || "Deleted equipment",
        },
        detail: timingText(r) + (r.reservedFor ? `, for ${r.reservedFor}` : ""),
        row: () => <ReservationRow reservation={r} topicId={topicId} />,
      } satisfies Shown,
    })),
  ].sort((a, b) => a.at - b.at);
  return [
    ...timed.map((t) => t.shown),
    ...item.tasks.map((t): Shown => {
      const due =
        t.open && t.dueDate
          ? `${t.overdue ? "overdue, " : "due "}${dayTitle(t.dueDate)}`
          : "";
      return {
        item: { kind: "task", field: "taskIds", id: t.id, name: t.title },
        detail: [partyNames(t.assigneeParties), due].filter(Boolean).join(", "),
        done: !t.open,
        row: () => <TaskRow task={t} topicId={topicId} />,
      };
    }),
    ...item.onCallRoles.map((r): Shown => ({
      item: { kind: "oncall", field: "onCallRoleIds", id: r.id, name: r.name },
      detail: r.primaryParty?.name ?? "Nobody",
      row: () => <RoleRow role={r} topicId={topicId} />,
    })),
    ...item.equipment.map((e): Shown => ({
      item: {
        kind: "equipment",
        field: "equipmentIds",
        id: e.id,
        name: e.name,
      },
      detail: e.status !== "IN_SERVICE" && <StatusPill status={e.status} />,
      row: () => <EquipmentRow equipment={e} topicId={topicId} />,
    })),
    ...item.documents.map((d): Shown => ({
      item: {
        kind: "document",
        field: "documentIds",
        id: d.id,
        name: d.title,
      },
      document: d.kind === "PDF" ? "PDF" : "DOCUMENT",
    })),
    ...item.notes.map((n): Shown => ({
      item: { kind: "document", field: "noteIds", id: n.id, name: n.title },
      document: "NOTE",
    })),
    ...item.photos.map((p): Shown => ({
      item: {
        kind: "photo",
        field: "photoAssetIds",
        id: p.id,
        name: "Photo",
      },
      thumb: p.thumbUrl,
    })),
  ];
}
