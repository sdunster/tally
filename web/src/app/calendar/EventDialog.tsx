import { useState } from "react";
import { graphql, useFragment, useRelayEnvironment } from "react-relay";
import { Link, Navigate } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { mutate } from "../../lib/mutate";
import { errorText } from "../../lib/relayErrors";
import DeleteButton from "../tasks/DeleteButton";
import type { EventDialog_footer$key } from "./__generated__/EventDialog_footer.graphql";
import type { EventDialogDeleteMutation } from "./__generated__/EventDialogDeleteMutation.graphql";
import type { EventDialogQuery } from "./__generated__/EventDialogQuery.graphql";
import EventEditor, { type EventEditorProps } from "./EventEditor";
import type { daysWindow } from "./items";
import { removeEvent } from "./store";

interface Props extends Omit<EventEditorProps, "event" | "onReload"> {
  /** The days being shown, which a deleted event is taken from. */
  window: ReturnType<typeof daysWindow>;
  onDeleted: () => void;
}

/** One event to read or change, or a new one when there is no `eventId`. */
export default function EventDialog({
  eventId,
  onClose,
  ...props
}: Props & { eventId: string | null; onClose: () => void }) {
  return (
    <Dialog title={eventId ? "Event" : "New event"} onClose={onClose}>
      {eventId ? (
        <Existing eventId={eventId} {...props} />
      ) : (
        <EventEditor event={null} {...props} />
      )}
    </Dialog>
  );
}

function Existing({ eventId, ...props }: Props & { eventId: string }) {
  const [reads, setReads] = useState(0);
  const { calendarEvent: event } = useRetryableLazyLoadQuery<EventDialogQuery>(
    graphql`
      query EventDialogQuery($id: ID!) {
        calendarEvent(id: $id) {
          locationId
          ...EventEditor_event
          ...EventDialog_footer
        }
      }
    `,
    { id: eventId },
    { fetchPolicy: "network-only", fetchKey: reads },
  );
  if (!event) return <p className="m-0">This event has been deleted.</p>;
  // A link to it from somewhere else.
  if (event.locationId !== props.unitId)
    return (
      <Navigate
        to={`/app/u/${event.locationId}/calendar?event=${eventId}`}
        replace
      />
    );
  return (
    <>
      <EventEditor
        key={reads}
        event={event}
        onReload={() => setReads((n) => n + 1)}
        {...props}
      />
      <Footer event={event} {...props} />
    </>
  );
}

function Footer({
  event: eventKey,
  unitId,
  window,
  onDeleted,
}: Pick<Props, "unitId" | "window" | "onDeleted"> & {
  event: EventDialog_footer$key;
}) {
  const event = useFragment(
    graphql`
      fragment EventDialog_footer on CalendarEvent {
        id
        title
        repeat
        createdBy
      }
    `,
    eventKey,
  );
  const environment = useRelayEnvironment();
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    setProblem(null);
    try {
      await mutate<EventDialogDeleteMutation>(
        environment,
        graphql`
          mutation EventDialogDeleteMutation($id: ID!) {
            deleteCalendarEvent(id: $id)
          }
        `,
        { id: event.id },
        { updater: (store) => removeEvent(store, unitId, window, event.id) },
      );
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const history = new URLSearchParams({
    entity: event.id,
    label: event.title,
    etype: "calendar_event",
  });
  return (
    <footer className="mt-6 border-t border-line-faint pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
        {event.createdBy && <span>Added by {event.createdBy}</span>}
        <Link
          to={`/app/u/${unitId}/audit?${history}`}
          className="text-navy underline"
        >
          History
        </Link>
        <div className="ml-auto text-base">
          <DeleteButton
            name={event.title}
            question={
              event.repeat
                ? "Every occurrence goes, for everyone at the unit."
                : "It goes for everyone at the unit."
            }
            onDelete={remove}
          />
        </div>
      </div>
      {problem && (
        <p role="alert" className="mb-0 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </footer>
  );
}
