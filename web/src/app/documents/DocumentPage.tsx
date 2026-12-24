import { useState } from "react";
import { graphql, useFragment } from "react-relay";
import { Link, useNavigate, useParams } from "react-router";

import Dialog from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import { formatDateTime } from "../audit/format";
import DocumentViewer, { Pdf } from "../meetings/DocumentViewer";
import Markdown from "../meetings/Markdown";
import { outlineButton, primaryButton } from "../meetings/styles";
import type { DocumentPage_document$key } from "./__generated__/DocumentPage_document.graphql";
import type { DocumentPageQuery } from "./__generated__/DocumentPageQuery.graphql";
import { readPolicy } from "./actions";
import Deleted from "./Deleted";
import FileButton from "./FileButton";
import { formatBytes } from "./files";
import Problem from "./Problem";
import UnitPage from "./UnitPage";
import { useDocumentActions } from "./useDocumentActions";

/** One document: a note's text, or a PDF with its description. */
export default function DocumentPage() {
  const { documentId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => <Loaded key={documentId} id={documentId} unit={unit} />}
    </UnitPage>
  );
}

interface Unit {
  id: string;
  name: string;
}

function Loaded({ id, unit }: { id: string; unit: Unit }) {
  const [fetchPolicy] = useState(readPolicy);
  const { document } = useRetryableLazyLoadQuery<DocumentPageQuery>(
    graphql`
      query DocumentPageQuery($id: ID!) @throwOnFieldError {
        document(id: $id) {
          locationId
          ...DocumentPage_document
        }
      }
    `,
    { id },
    { fetchPolicy },
  );
  return document?.locationId === unit.id ? (
    <Document document={document} unit={unit} />
  ) : (
    <Deleted unitId={unit.id} />
  );
}

function Document({
  document,
  unit,
}: {
  document: DocumentPage_document$key;
  unit: Unit;
}) {
  const d = useFragment(
    graphql`
      fragment DocumentPage_document on Document {
        id
        locationId
        kind
        title
        content
        version
        folder {
          id
          name
        }
        file {
          fileName
          byteSize
        }
        createdAt
        createdBy
        updatedAt
        updatedBy
      }
    `,
    document,
  );
  const navigate = useNavigate();
  const actions = useDocumentActions(unit.id);
  const [open, setOpen] = useState<"full" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const base = `/app/u/${unit.id}/documents`;
  const isPdf = d.kind === "PDF";

  const replaceFile = (file: File) => {
    setProblem(null);
    setBusy(true);
    actions
      .replaceFile(d.id, d.version, file)
      .catch((error: unknown) =>
        setProblem(`The file hasn't been replaced. ${errorText(error)}`),
      )
      .finally(() => setBusy(false));
  };
  const remove = () => {
    setProblem(null);
    setBusy(true);
    actions.remove(d.id).then(
      () => navigate(base),
      (error: unknown) => {
        setProblem(errorText(error));
        setBusy(false);
      },
    );
  };
  const by = (who: string | null | undefined) => (who ? ` by ${who}` : "");

  return (
    <article className={cn("mx-auto", isPdf ? "max-w-5xl" : "max-w-3xl")}>
      <nav className="mb-2 text-sm text-ink-muted">
        <Link to={base} className="text-ink-muted no-underline hover:underline">
          Documents
        </Link>
        {d.folder && (
          <>
            {" / "}
            <Link
              to={`${base}?folder=${d.folder.id}`}
              className="text-ink-muted no-underline hover:underline"
            >
              {d.folder.name}
            </Link>
          </>
        )}
      </nav>
      <div className="flex flex-wrap items-start gap-2">
        <h1 className="m-0 mr-auto min-w-0 font-title text-3xl wrap-break-word text-navy">
          {d.title}
        </h1>
        {isPdf && (
          <>
            <button
              type="button"
              className={outlineButton}
              onClick={() => setOpen("full")}
            >
              Full screen
            </button>
            <FileButton
              accept=".pdf,application/pdf"
              disabled={busy}
              className={outlineButton}
              onPick={replaceFile}
            >
              Replace file
            </FileButton>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          className={outlineButton}
          onClick={() => setOpen("delete")}
        >
          Delete
        </button>
        <Link
          to={`${base}/${d.id}/edit`}
          className={cn(
            primaryButton,
            "border border-navy py-1.5 no-underline",
          )}
        >
          Edit
        </Link>
      </div>
      {busy && open === null && <Muted role="status">Uploading…</Muted>}
      {open !== "delete" && <Problem text={problem} />}

      {(d.content.trim() || !isPdf) && (
        <div className="mt-6 text-lg/relaxed">
          {d.content.trim() ? (
            <Markdown text={d.content} />
          ) : (
            <Muted className="m-0">No text yet.</Muted>
          )}
        </div>
      )}
      {d.file && (
        <figure className="m-0 mt-6">
          <div className="h-[80dvh] overflow-hidden rounded-xl border border-line">
            {/* A new file needs a new link. */}
            <Pdf key={d.version} id={d.id} title={d.title} />
          </div>
          <figcaption className="mt-2 text-sm text-ink-muted">
            {d.file.fileName}, {formatBytes(d.file.byteSize)}
          </figcaption>
        </figure>
      )}

      <footer className="mt-8 border-t border-line-faint pt-3 text-sm text-ink-muted">
        <p className="m-0">
          Added {formatDateTime(d.createdAt)}
          {by(d.createdBy)}
        </p>
        {d.updatedAt > d.createdAt && (
          <p className="m-0">
            Last edited {formatDateTime(d.updatedAt)}
            {by(d.updatedBy)}
          </p>
        )}
        <p className="m-0 mt-1">
          <Link
            to={`/app/u/${unit.id}/audit?${new URLSearchParams({ entity: d.id, label: d.title, etype: "document" })}`}
            className="text-navy underline"
          >
            Change history
          </Link>
        </p>
      </footer>

      {open === "full" && (
        <DocumentViewer
          document={{ id: d.id, title: d.title, kind: "PDF" }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "delete" && (
        <Dialog title={`Delete “${d.title}”?`} onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-4">
            <p className="m-0">
              It will be removed for everyone in {unit.name}. It can be restored
              from Recently deleted for 30 days.
            </p>
            <Problem text={problem} />
            <button
              type="button"
              disabled={busy}
              className={`${primaryButton} self-end`}
              onClick={remove}
            >
              Delete
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
}
