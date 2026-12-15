import { useState } from "react";
import { graphql, useFragment } from "react-relay";

import type { AuditEventRow_event$key } from "./__generated__/AuditEventRow_event.graphql";
import {
  capitalise,
  fieldLabel,
  formatDateTime,
  formatValue,
  isLongText,
  memberSentence,
  typeNoun,
  verbPhrase,
  viaPhrase,
} from "./format";

const timeFormat = new Intl.DateTimeFormat("en-AU", {
  hour: "numeric",
  minute: "2-digit",
});

/**
 * One change: who did what to which record, when, and why; open it to see each field's
 * before and after.
 */
export default function AuditEventRow({
  event: eventKey,
  onShowHistory,
}: {
  event: AuditEventRow_event$key;
  /** Show every change to this record; absent when that is what is showing. */
  onShowHistory?: (entityId: string, label: string, entityType: string) => void;
}) {
  const event = useFragment(
    graphql`
      fragment AuditEventRow_event on ChangeEvent {
        at
        entityType
        entityId
        action
        label
        comment
        actorId
        actorName
        isSystem
        via
        changes {
          field
          before
          after
        }
        people {
          id
          name
        }
        references {
          id
          name
        }
      }
    `,
    eventKey,
  );
  const [open, setOpen] = useState(false);
  const people = new Map<string, string | null>(
    [...event.people, ...event.references].map((p) => [p.id, p.name ?? null]),
  );
  const actor = event.isSystem
    ? "Tally"
    : (event.actorName ?? "A former member");
  const via = viaPhrase(event.via);
  // A member event reads around the member's name, which is its label.
  const member =
    event.entityType === "member"
      ? memberSentence(
          event,
          event.actorId === event.entityId,
          event.label.trim(),
        )
      : null;
  const label = member ? member.subject : event.label.trim();
  // A creation's "changes" are what it was made with; worth a look, but not "before".
  const isCreation = event.action === "created";
  const fields = event.changes.filter(
    // Shown as one "location" row, from latitude.
    (c) => c.field !== "longitude",
  );

  return (
    <li className="border-b border-black/10 py-3 last:border-b-0 dark:border-white/10">
      <div className="flex items-baseline gap-3">
        <time
          className="w-16 shrink-0 text-sm text-ink-muted tabular-nums"
          dateTime={new Date(event.at * 1000).toISOString()}
          title={formatDateTime(event.at)}
        >
          {timeFormat.format(new Date(event.at * 1000))}
        </time>
        <div className="min-w-0 flex-1">
          <p className="m-0 leading-snug">
            <span className="font-semibold">{actor}</span>{" "}
            {member ? member.verb : verbPhrase(event)}
            {label && (
              <>
                {" "}
                {onShowHistory ? (
                  <button
                    type="button"
                    className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-navy underline decoration-navy/30 underline-offset-2 hover:decoration-navy"
                    onClick={() =>
                      onShowHistory(event.entityId, label, event.entityType)
                    }
                    title={`Every change to this ${typeNoun(event.entityType)}`}
                  >
                    {label}
                  </button>
                ) : (
                  <span className="font-semibold">{label}</span>
                )}
              </>
            )}
            {member?.after}
            {via && <span className="text-ink-muted"> · {via}</span>}
          </p>
          {event.comment && (
            <p className="mt-1 mb-0 border-l-2 border-brand/50 pl-3 text-ink-muted italic">
              “{event.comment}”
            </p>
          )}
          {fields.length > 0 && (
            <button
              type="button"
              className="mt-1 cursor-pointer border-0 bg-transparent p-0 text-sm text-ink-muted underline-offset-2 hover:underline"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {open ? "Hide details" : "Details"}
            </button>
          )}
          {open && (
            <dl className="mt-2 mb-0 grid grid-cols-[minmax(6rem,max-content)_1fr] gap-x-4 gap-y-2 text-sm">
              {fields.map((c) => {
                const location = c.field === "latitude";
                const lng = event.changes.find((x) => x.field === "longitude");
                const show = (
                  json: string | null | undefined,
                  other?: string | null,
                ) =>
                  location
                    ? json == null
                      ? "—"
                      : `${formatValue(c.field, json, people)}, ${formatValue("longitude", other, people)}`
                    : formatValue(c.field, json, people);
                const long = isLongText(c.before) || isLongText(c.after);
                return (
                  <div key={c.field} className="contents">
                    <dt className="text-ink-muted">
                      {capitalise(fieldLabel(c.field))}
                    </dt>
                    <dd className="m-0 min-w-0">
                      {long ? (
                        <LongTextChange
                          before={isCreation ? null : show(c.before)}
                          after={show(c.after)}
                        />
                      ) : isCreation ? (
                        show(c.after, lng?.after)
                      ) : (
                        <>
                          <span className="text-ink-muted line-through decoration-ink-muted/50">
                            {show(c.before, lng?.before)}
                          </span>{" "}
                          → {show(c.after, lng?.after)}
                        </>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </div>
      </div>
    </li>
  );
}

function LongTextChange({
  before,
  after,
}: {
  before: string | null;
  after: string;
}) {
  const block =
    "m-0 max-h-64 overflow-auto rounded-lg p-3 font-sans text-sm whitespace-pre-wrap";
  return (
    <div className="flex flex-col gap-2">
      {before !== null && (
        <div>
          <div className="text-xs text-ink-muted">Before</div>
          <pre className={`${block} bg-red-900/5 dark:bg-red-400/10`}>
            {before}
          </pre>
        </div>
      )}
      <div>
        {before !== null && <div className="text-xs text-ink-muted">After</div>}
        <pre className={`${block} bg-green-900/5 dark:bg-green-400/10`}>
          {after}
        </pre>
      </div>
    </div>
  );
}
