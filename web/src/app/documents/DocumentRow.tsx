import { graphql, useFragment } from "react-relay";
import { Link } from "react-router";

import { whenText } from "../meetings/time";
import type { DocumentRow_document$key } from "./__generated__/DocumentRow_document.graphql";
import DocumentIcon from "./DocumentIcon";
import { formatBytes } from "./files";
import { snippet } from "./format";

/** A document in the unit's list. */
export default function DocumentRow({
  document,
  unitId,
  showFolder,
}: {
  document: DocumentRow_document$key;
  unitId: string;
  showFolder: boolean;
}) {
  const d = useFragment(
    graphql`
      fragment DocumentRow_document on Document {
        id
        kind
        title
        content
        updatedAt
        folder {
          id
          name
        }
        file {
          byteSize
        }
      }
    `,
    document,
  );
  const text = snippet(d.content);
  const meta = [
    whenText(d.updatedAt),
    d.file && formatBytes(d.file.byteSize),
    showFolder && d.folder?.name,
  ].filter(Boolean);
  return (
    <li className="border-b border-line-faint last:border-b-0">
      <Link
        to={`/app/u/${unitId}/documents/${d.id}`}
        className="flex items-start gap-3 rounded-lg px-3 py-3 text-ink no-underline hover:bg-surface-raised"
      >
        <DocumentIcon kind={d.kind} />
        <span className="min-w-0 flex-1">
          <span className="block text-lg/snug font-semibold wrap-break-word">
            {d.title}
          </span>
          {text && <span className="block truncate">{text}</span>}
          <span className="block text-sm text-ink-muted">
            {meta.join(" · ")}
          </span>
        </span>
      </Link>
    </li>
  );
}
