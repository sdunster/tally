import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import type { EventRow_occurrence$key } from "./__generated__/EventRow_occurrence.graphql";
import EventForm from "./EventForm";
import LinkedRow from "./LinkedRow";
import { outlineButton } from "./styles";
import { timingText } from "./time";

/** A calendar event on a topic: the occurrence nearest the meeting. */
export default function EventRow({
  occurrence: occurrenceKey,
  topicId,
}: {
  occurrence: EventRow_occurrence$key;
  topicId: string;
}) {
  const occurrence = useFragment(
    // The times are read by timingText.
    /* eslint-disable relay/unused-fields */
    graphql`
      fragment EventRow_occurrence on CalendarEventOccurrence {
        startTime
        endTime
        startDate
        endDate
        event {
          id
          title
          repeat
        }
      }
    `,
    /* eslint-enable relay/unused-fields */
    occurrenceKey,
  );
  const [editing, setEditing] = useState(false);
  const { event } = occurrence;
  return (
    <LinkedRow
      kind="Event"
      field="calendarEventIds"
      id={event.id}
      topicId={topicId}
    >
      <span>{event.title}</span>
      <span className="text-base text-ink-muted">
        {timingText(occurrence)}
        {event.repeat === "WEEKLY" && ", every week"}
        {event.repeat === "DAILY" && ", every day"}
      </span>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={`${outlineButton} py-0.5 text-base opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
      >
        Edit
      </button>
      {editing && (
        <EventForm eventId={event.id} onClose={() => setEditing(false)} />
      )}
    </LinkedRow>
  );
}
