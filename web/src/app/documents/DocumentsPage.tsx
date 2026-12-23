import { Suspense, useState } from "react";
import { graphql } from "react-relay";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { errorText } from "../../lib/relayErrors";
import { cn } from "../../lib/tw";
import { field, outlineButton, primaryButton } from "../meetings/styles";
import type { DocumentsPageQuery } from "./__generated__/DocumentsPageQuery.graphql";
import type { DocumentsPageUsageQuery } from "./__generated__/DocumentsPageUsageQuery.graphql";
import { readPolicy } from "./actions";
import DocumentRow from "./DocumentRow";
import FileButton from "./FileButton";
import { formatBytes, readTextFile } from "./files";
import FoldersDialog from "./FoldersDialog";
import { titleMatches } from "./format";
import Problem from "./Problem";
import UnitPage from "./UnitPage";
import { useDocumentActions } from "./useDocumentActions";

/**
 * A unit's documents (beta): its notes and PDFs together, newest change first. The
 * folder shown is in the URL (`folder`).
 */
export default function DocumentsPage() {
  return (
    <UnitPage>
      {(unit) => <Documents key={unit.id} unitId={unit.id} name={unit.name} />}
    </UnitPage>
  );
}

function Documents({ unitId, name }: { unitId: string; name: string }) {
  const navigate = useNavigate();
  const actions = useDocumentActions(unitId);
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const [managing, setManaging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fetchPolicy] = useState(readPolicy);
  const data = useRetryableLazyLoadQuery<DocumentsPageQuery>(
    graphql`
      query DocumentsPageQuery($unitId: ID!) @throwOnFieldError {
        documents(locationId: $unitId) {
          id
          title
          updatedAt
          folder {
            id
          }
          ...DocumentRow_document
        }
        documentFolders(locationId: $unitId) {
          id
          name
        }
      }
    `,
    { unitId },
    { fetchPolicy },
  );

  const documents = data.documents.toSorted(
    (a, b) => b.updatedAt - a.updatedAt,
  );
  const folders = data.documentFolders.toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );
  const folder = folders.find((f) => f.id === params.get("folder"));
  const inFolder = folder
    ? documents.filter((d) => d.folder?.id === folder.id)
    : documents;
  const shown = inFolder.filter((d) => titleMatches(d.title, search));
  const base = `/app/u/${unitId}/documents`;
  const newNote = folder ? `${base}/new?folder=${folder.id}` : `${base}/new`;

  const addPdf = (file: File) => {
    setProblem(null);
    setUploading(true);
    actions
      .addPdf(file, folder?.id ?? null)
      .then((id) => navigate(`${base}/${id}`))
      .catch((error: unknown) => {
        setProblem(`The PDF hasn't been added. ${errorText(error)}`);
        setUploading(false);
      });
  };
  const importText = (file: File) => {
    setProblem(null);
    readTextFile(file).then(
      (imported) => navigate(newNote, { state: { imported } }),
      (error: unknown) => setProblem(errorText(error)),
    );
  };

  return (
    <div className="mx-auto max-w-5xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {name}
        </Link>
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 mr-auto font-title text-3xl text-navy">Documents</h1>
        <FileButton
          accept=".txt,.md,.markdown,text/plain,text/markdown"
          disabled={uploading}
          className={outlineButton}
          onPick={importText}
        >
          Import text
        </FileButton>
        <FileButton
          accept=".pdf,application/pdf"
          disabled={uploading}
          className={outlineButton}
          onPick={addPdf}
        >
          {uploading ? "Uploading…" : "Add PDF"}
        </FileButton>
        <Link to={newNote} className={cn(primaryButton, "no-underline")}>
          New note
        </Link>
      </div>
      <Muted className="mt-1 mb-6">
        Documents is in beta. It holds your unit's notes and PDFs together, and
        will replace Notes in the app. Your unit's notes will move here
        automatically, so there's no need to copy them across.
      </Muted>
      <Problem text={problem} />

      <div className="mt-4 grid gap-x-8 gap-y-6 lg:grid-cols-[14rem_1fr]">
        <aside>
          <nav
            aria-label="Folders"
            className="flex flex-wrap gap-1 lg:flex-col"
          >
            <FolderLink
              to={base}
              name="All documents"
              count={documents.length}
              current={!folder}
            />
            {folders.map((f) => (
              <FolderLink
                key={f.id}
                to={`${base}?folder=${f.id}`}
                name={f.name}
                count={documents.filter((d) => d.folder?.id === f.id).length}
                current={f === folder}
              />
            ))}
          </nav>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-line-faint px-3 pt-3 text-sm lg:flex-col">
            <button
              type="button"
              onClick={() => setManaging(true)}
              className="cursor-pointer self-start text-navy underline"
            >
              Manage folders
            </button>
            <Link to={`${base}/deleted`} className="text-navy underline">
              Recently deleted
            </Link>
            <Suspense>
              <Usage unitId={unitId} />
            </Suspense>
          </div>
        </aside>

        <section aria-label={folder?.name ?? "All documents"}>
          <input
            type="search"
            aria-label="Search titles"
            placeholder="Search titles"
            className={field}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {shown.length === 0 && (
            <Muted className="px-3 py-6">
              {search.trim()
                ? `Nothing with “${search.trim()}” in the title.`
                : folder
                  ? "Nothing in this folder yet."
                  : "No documents yet. Write a note, or add a PDF."}
            </Muted>
          )}
          <ul className="m-0 mt-2 flex list-none flex-col p-0">
            {shown.map((d) => (
              <DocumentRow
                key={d.id}
                document={d}
                unitId={unitId}
                showFolder={!folder}
              />
            ))}
          </ul>
        </section>
      </div>

      {managing && (
        <FoldersDialog
          folders={folders}
          actions={actions}
          onClose={() => setManaging(false)}
        />
      )}
    </div>
  );
}

function FolderLink({
  to,
  name,
  count,
  current,
}: {
  to: string;
  name: string;
  count: number;
  current: boolean;
}) {
  return (
    <Link
      to={to}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex min-w-0 items-baseline gap-2 rounded-lg px-3 py-1.5 text-ink no-underline hover:bg-surface-raised",
        current && "bg-surface-sunken font-semibold hover:bg-surface-sunken",
      )}
    >
      <span className="min-w-0 wrap-break-word">{name}</span>
      <span className="ml-auto text-sm font-normal text-ink-muted">
        {count}
      </span>
    </Link>
  );
}

/** How much of the unit's space its PDFs take up. Nothing, if that can't be read. */
function Usage({ unitId }: { unitId: string }) {
  const { documentUsage } = useRetryableLazyLoadQuery<DocumentsPageUsageQuery>(
    graphql`
      query DocumentsPageUsageQuery($unitId: ID!) {
        documentUsage(locationId: $unitId) @catch(to: NULL) {
          bytes
          quotaBytes
        }
      }
    `,
    { unitId },
    { fetchPolicy: "store-and-network" },
  );
  return (
    documentUsage && (
      <Muted className="m-0">
        PDFs use {formatBytes(documentUsage.bytes)} of{" "}
        {formatBytes(documentUsage.quotaBytes)}
      </Muted>
    )
  );
}
