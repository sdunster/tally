import { useState } from "react";
import { graphql, useFragment } from "react-relay";
import { Link, useNavigate } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../lib/relayErrors";
import { outlineButton } from "../meetings/styles";
import type { DeletedDocumentsPage_document$key } from "./__generated__/DeletedDocumentsPage_document.graphql";
import type { DeletedDocumentsPageQuery } from "./__generated__/DeletedDocumentsPageQuery.graphql";
import { readPolicy } from "./actions";
import DocumentIcon from "./DocumentIcon";
import { deletedLine } from "./format";
import Problem from "./Problem";
import UnitPage from "./UnitPage";
import { useDocumentActions } from "./useDocumentActions";

/** A unit's deleted documents, which anyone in the unit can restore for 30 days. */
export default function DeletedDocumentsPage() {
  return (
    <UnitPage>
      {(unit) => <DeletedDocuments unitId={unit.id} name={unit.name} />}
    </UnitPage>
  );
}

function DeletedDocuments({ unitId, name }: { unitId: string; name: string }) {
  const navigate = useNavigate();
  const actions = useDocumentActions(unitId);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fetchPolicy] = useState(readPolicy);
  const { deletedDocuments } =
    useRetryableLazyLoadQuery<DeletedDocumentsPageQuery>(
      graphql`
        query DeletedDocumentsPageQuery($unitId: ID!) @throwOnFieldError {
          deletedDocuments(locationId: $unitId) {
            id
            ...DeletedDocumentsPage_document
          }
        }
      `,
      { unitId },
      { fetchPolicy },
    );
  const base = `/app/u/${unitId}/documents`;

  const restore = (id: string) => {
    setProblem(null);
    setRestoring(true);
    actions.restore(id).then(
      () => navigate(`${base}/${id}`),
      (error: unknown) => {
        setProblem(errorText(error));
        setRestoring(false);
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Documents
        </Link>
      </nav>
      <h1 className="m-0 font-title text-3xl text-navy">Recently deleted</h1>
      <Muted className="mt-1 mb-6">
        Deleted notes and PDFs stay here for 30 days, and anyone in {name} can
        restore them. Their space is freed as soon as they're deleted.
      </Muted>
      <Problem text={problem} />
      {deletedDocuments.length === 0 && (
        <Muted className="py-6">
          Nothing has been deleted in the last 30 days.
        </Muted>
      )}
      <ul className="m-0 flex list-none flex-col p-0">
        {deletedDocuments.map((d) => (
          <Row
            key={d.id}
            document={d}
            disabled={restoring}
            onRestore={() => restore(d.id)}
          />
        ))}
      </ul>
    </div>
  );
}

function Row({
  document,
  disabled,
  onRestore,
}: {
  document: DeletedDocumentsPage_document$key;
  disabled: boolean;
  onRestore: () => void;
}) {
  const d = useFragment(
    graphql`
      fragment DeletedDocumentsPage_document on Document {
        kind
        title
        deletedAt
        purgeAt
      }
    `,
    document,
  );
  return (
    <li className="flex items-center gap-3 border-b border-line-faint px-3 py-3 last:border-b-0">
      <DocumentIcon kind={d.kind} />
      <span className="min-w-0 flex-1">
        <span className="block text-lg/snug font-semibold wrap-break-word">
          {d.title}
        </span>
        <span className="block text-sm text-ink-muted">
          {deletedLine(d.deletedAt, d.purgeAt)}
        </span>
      </span>
      <button
        type="button"
        aria-label={`Restore ${d.title}`}
        disabled={disabled}
        className={outlineButton}
        onClick={onRestore}
      >
        Restore
      </button>
    </li>
  );
}
