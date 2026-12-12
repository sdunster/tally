import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import Dialog from "../../components/ui/Dialog";
import { resolveApiUrl } from "../../lib/api";
import type { TopicView_item$key } from "./__generated__/TopicView_item.graphql";
import DocumentViewer, { type Readable } from "./DocumentViewer";
import EquipmentRow from "./EquipmentRow";
import EventRow from "./EventRow";
import LinkedRow from "./LinkedRow";
import { useMeeting } from "./MeetingContext";
import { partyInput } from "./parties";
import PartyPicker from "./PartyPicker";
import { PhotoViewer } from "./PhotoViewer";
import ReservationRow from "./ReservationRow";
import RoleRow from "./RoleRow";
import { quietButton } from "./styles";
import TaskRow from "./TaskRow";
import TopicText from "./TopicText";

/** The topic being talked about: its text, then everything linked to it. */
export default function TopicView({
  item: itemKey,
  number,
  count,
  editing,
  onEdit,
  onDelete,
}: {
  item: TopicView_item$key;
  number: number;
  count: number;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onDelete: () => void;
}) {
  const item = useFragment(
    // The version and IDs are read from the store when the topic is changed (see
    // session.ts), which the rule can't see.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment TopicView_item on AgendaItem {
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
          ...TaskRow_task
        }
        equipment {
          id
          ...EquipmentRow_equipment
        }
        onCallRoles {
          id
          ...RoleRow_role
        }
        calendarEvents {
          event {
            id
          }
          ...EventRow_occurrence
        }
        reservations {
          id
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
  const { session, run, say } = useMeeting();
  const [choosing, setChoosing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [reading, setReading] = useState<Readable | null>(null);

  const readable: (Readable & { field: "noteIds" | "documentIds" })[] = [
    ...item.documents.map((d) => ({
      id: d.id,
      title: d.title,
      kind: d.kind === "PDF" ? ("PDF" as const) : ("DOCUMENT" as const),
      field: "documentIds" as const,
    })),
    ...item.notes.map((n) => ({
      ...n,
      kind: "NOTE" as const,
      field: "noteIds" as const,
    })),
  ];
  const topicId = item.id;

  return (
    <article>
      <div className="mb-1 flex items-center gap-2 text-ink-muted">
        <span>
          {number} of {count}
        </span>
        <button
          type="button"
          title="Change presenter"
          onClick={() => setChoosing(true)}
          className={`${quietButton} py-0.5`}
        >
          {item.presenterParty?.name ?? "No presenter"}
        </button>
        {confirming ? (
          <span className="ml-auto flex items-center gap-2">
            Delete this topic?
            <button
              type="button"
              autoFocus
              onClick={onDelete}
              className="cursor-pointer rounded-lg bg-red-700 px-3 py-0.5 text-white hover:bg-red-600"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className={`${quietButton} py-0.5`}
            >
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${quietButton} ml-auto py-0.5`}
          >
            Delete
          </button>
        )}
      </div>

      <TopicText
        session={session}
        topicId={topicId}
        text={item.text}
        editing={editing}
        onEdit={onEdit}
        onSay={say}
      />

      <ul className="mt-6 mb-0 list-none p-0">
        {item.onCallRoles.map((r) => (
          <RoleRow key={r.id} role={r} topicId={topicId} />
        ))}
        {item.tasks.map((t) => (
          <TaskRow key={t.id} task={t} topicId={topicId} />
        ))}
        {item.calendarEvents.map((o) => (
          <EventRow key={o.event.id} occurrence={o} topicId={topicId} />
        ))}
        {item.reservations.map((r) => (
          <ReservationRow key={r.id} reservation={r} topicId={topicId} />
        ))}
        {item.equipment.map((e) => (
          <EquipmentRow key={e.id} equipment={e} topicId={topicId} />
        ))}
        {readable.map((d) => (
          <LinkedRow
            key={`${d.field}:${d.id}`}
            kind={d.kind === "PDF" ? "PDF" : "Document"}
            field={d.field}
            id={d.id}
            topicId={topicId}
          >
            <button
              type="button"
              onClick={() => setReading(d)}
              className="cursor-pointer text-left text-navy underline"
            >
              {d.title}
            </button>
          </LinkedRow>
        ))}
      </ul>

      {item.photos.length > 0 && (
        <ul className="mt-6 mb-0 flex list-none flex-wrap gap-3 p-0">
          {item.photos.map((p, i) => (
            <li key={p.id} className="group relative">
              <button
                type="button"
                aria-label={`Show photo ${i + 1} full screen`}
                onClick={() => setPhoto(i)}
                className="block h-44 cursor-zoom-in overflow-hidden rounded-xl border-0 bg-surface-sunken p-0"
              >
                {p.thumbUrl && (
                  <img
                    src={resolveApiUrl(p.thumbUrl)}
                    alt=""
                    className="h-full w-auto"
                  />
                )}
              </button>
              <button
                type="button"
                aria-label={`Take photo ${i + 1} off the topic`}
                onClick={() =>
                  void run(() => session.unlink(topicId, "photoAssetIds", p.id))
                }
                className="absolute top-2 right-2 size-8 cursor-pointer rounded-full bg-black/60 text-xl/none text-white opacity-0 group-hover:opacity-100 hover:bg-black focus-visible:opacity-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {choosing && (
        <Dialog title="Who is presenting?" onClose={() => setChoosing(false)}>
          <PartyPicker
            selected={item.presenterParty ? [item.presenterParty] : []}
            onPick={async (p) => {
              const worked = await run(() =>
                session.updateTopic(topicId, () => ({
                  presenterParty: partyInput(p),
                })),
              );
              if (worked) setChoosing(false);
            }}
          />
        </Dialog>
      )}
      {photo !== null && (
        <PhotoViewer
          label="Photos"
          photos={item.photos}
          initial={photo}
          onClose={() => setPhoto(null)}
        />
      )}
      {reading && (
        <DocumentViewer document={reading} onClose={() => setReading(null)} />
      )}
    </article>
  );
}
