import type { ReactNode } from "react";
import { graphql } from "react-relay";
import { Link, useLocation, useParams, useSearchParams } from "react-router";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import type { EditorPagesEditQuery } from "./__generated__/EditorPagesEditQuery.graphql";
import type { EditorPagesNewQuery } from "./__generated__/EditorPagesNewQuery.graphql";
import Deleted from "./Deleted";
import Editor from "./Editor";
import type { ImportedText } from "./files";
import UnitPage from "./UnitPage";

/**
 * A new note, in the folder in the URL (`folder`) if there is one, and with the text of
 * an imported file if it was opened with that.
 */
export function NewNotePage() {
  return <UnitPage>{(unit) => <NewNote unitId={unit.id} />}</UnitPage>;
}

/** Editing a note, or a PDF's title, description and folder. */
export function EditDocumentPage() {
  const { documentId = "" } = useParams();
  return (
    <UnitPage>
      {(unit) => (
        <EditDocument key={documentId} id={documentId} unitId={unit.id} />
      )}
    </UnitPage>
  );
}

function NewNote({ unitId }: { unitId: string }) {
  const [params] = useSearchParams();
  const { state } = useLocation() as {
    state: { imported?: ImportedText } | null;
  };
  const { documentFolders } = useRetryableLazyLoadQuery<EditorPagesNewQuery>(
    graphql`
      query EditorPagesNewQuery($unitId: ID!) @throwOnFieldError {
        documentFolders(locationId: $unitId) {
          id
          name
        }
      }
    `,
    { unitId },
  );
  const folderId = params.get("folder");
  return (
    <Page unitId={unitId} title="New note">
      <Editor
        unitId={unitId}
        document={null}
        folders={documentFolders.map(({ id, name }) => ({ id, name }))}
        initial={{
          title: state?.imported?.title ?? "",
          content: state?.imported?.content ?? "",
          folderId: documentFolders.some((f) => f.id === folderId)
            ? folderId
            : null,
        }}
      />
    </Page>
  );
}

function EditDocument({ id, unitId }: { id: string; unitId: string }) {
  const { document, documentFolders } =
    useRetryableLazyLoadQuery<EditorPagesEditQuery>(
      graphql`
        query EditorPagesEditQuery($id: ID!, $unitId: ID!) @throwOnFieldError {
          document(id: $id) {
            locationId
            kind
            title
            content
            version
            folder {
              id
            }
          }
          documentFolders(locationId: $unitId) {
            id
            name
          }
        }
      `,
      { id, unitId },
      // An edit made to an old version would clash with the newer one.
      { fetchPolicy: "network-only" },
    );
  if (document?.locationId !== unitId) return <Deleted unitId={unitId} />;
  const saved = {
    title: document.title,
    content: document.content,
    folderId: document.folder?.id ?? null,
    version: document.version,
  };
  const isPdf = document.kind === "PDF";
  return (
    <Page unitId={unitId} title={isPdf ? "Edit PDF" : "Edit note"}>
      <Editor
        unitId={unitId}
        document={{ id, saved }}
        isPdf={isPdf}
        folders={documentFolders.map(({ id, name }) => ({ id, name }))}
        initial={saved}
      />
    </Page>
  );
}

function Page({
  unitId,
  title,
  children,
}: {
  unitId: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <nav className="mb-2 text-sm">
        <Link
          to={`/app/u/${unitId}/documents`}
          className="text-ink-muted no-underline hover:underline"
        >
          Documents
        </Link>
      </nav>
      <h1 className="m-0 mb-4 font-title text-3xl text-navy">{title}</h1>
      {children}
    </div>
  );
}
