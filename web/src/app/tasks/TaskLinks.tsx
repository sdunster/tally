import { useState } from "react";
import { graphql } from "react-relay";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import DocumentViewer, { type Readable } from "../meetings/DocumentViewer";
import { matches } from "../meetings/parties";
import { field, outlineButton, quietButton } from "../meetings/styles";
import type { TaskLinksQuery } from "./__generated__/TaskLinksQuery.graphql";
import { documentKind, MAX_ATTACHED, type LinkItem } from "./attachments";

/** The notes and documents a task, equipment, event, map pin or on-call role links, on its form. */
export default function TaskLinks({
  unitId,
  links,
  onChange,
}: {
  unitId: string;
  links: readonly LinkItem[];
  onChange: (links: LinkItem[]) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  // Ones deleted since aren't shown, but still count.
  const full = links.length >= MAX_ATTACHED;
  return (
    <div className="flex flex-col items-start gap-3">
      <LinkRows
        links={links}
        onRemove={(id) => onChange(links.filter((l) => l.id !== id))}
      />
      {full ? (
        <span className="text-sm text-ink-muted">
          That’s the most notes and documents it can have.
        </span>
      ) : (
        <button
          type="button"
          aria-expanded={choosing}
          className={outlineButton}
          onClick={() => setChoosing((c) => !c)}
        >
          {choosing ? "Done" : "Link a note or document"}
        </button>
      )}
      {choosing && !full && (
        <Picker
          unitId={unitId}
          linked={new Set(links.map((l) => l.id))}
          onPick={(link) => onChange([...links, link])}
        />
      )}
    </div>
  );
}

function Picker({
  unitId,
  linked,
  onPick,
}: {
  unitId: string;
  linked: ReadonlySet<string>;
  onPick: (link: LinkItem) => void;
}) {
  const [query, setQuery] = useState("");
  const data = useRetryableLazyLoadQuery<TaskLinksQuery>(
    graphql`
      query TaskLinksQuery($unitId: ID!) {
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
    { unitId },
    { fetchPolicy: "store-and-network" },
  );
  const options: (LinkItem & { title: string })[] = [
    ...data.documents.map((d) => ({
      id: d.id,
      field: "documentIds" as const,
      kind: documentKind(d.kind),
      title: d.title,
    })),
    ...(data.notesRetired ? [] : data.tallyLocation.notes).map((n) => ({
      id: n.id,
      field: "noteIds" as const,
      kind: "NOTE" as const,
      title: n.title,
    })),
  ]
    .filter((o) => !linked.has(o.id))
    .sort((a, b) => a.title.localeCompare(b.title));
  const shown = options.filter((o) => matches(o.title, query));

  return (
    <div className="flex w-full flex-col gap-2">
      <input
        className={field}
        placeholder="Search"
        aria-label="Search notes and documents"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Not the form this is in.
          if (e.key === "Enter") e.preventDefault();
        }}
      />
      {shown.length === 0 && (
        <p className="m-0 text-ink-muted">
          {options.length > 0 ? "Nothing matches." : "No notes or documents."}
        </p>
      )}
      <ul className="m-0 max-h-60 list-none overflow-y-auto p-0">
        {shown.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              onClick={() => onPick(o)}
              className="flex w-full cursor-pointer items-baseline gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-raised"
            >
              <span className="min-w-0 flex-1 wrap-break-word">{o.title}</span>
              <span className="text-sm text-ink-muted">
                {KIND_NAMES[o.kind]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const KIND_NAMES: Record<Readable["kind"], string> = {
  NOTE: "Note",
  DOCUMENT: "Document",
  PDF: "PDF",
};

/** Linked notes and documents, each opening to read. */
export function LinkRows({
  links,
  onRemove,
}: {
  links: readonly LinkItem[];
  onRemove?: (id: string) => void;
}) {
  const [reading, setReading] = useState<Readable | null>(null);
  const shown = links.flatMap(({ id, kind, title }) =>
    title === null ? [] : [{ id, kind, title }],
  );
  if (shown.length === 0) return null;
  return (
    <>
      <ul className="m-0 w-full list-none p-0">
        {shown.map((l) => (
          <li key={l.id} className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setReading(l)}
              className="min-w-0 cursor-pointer py-1 text-left wrap-break-word text-navy underline"
            >
              {l.title || "Untitled"}
            </button>
            <span className="text-sm text-ink-muted">{KIND_NAMES[l.kind]}</span>
            {onRemove && (
              <button
                type="button"
                aria-label={`Unlink ${l.title}`}
                onClick={() => onRemove(l.id)}
                className={`${quietButton} ml-auto px-2 py-0 text-xl/none`}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {reading && (
        <DocumentViewer document={reading} onClose={() => setReading(null)} />
      )}
    </>
  );
}
