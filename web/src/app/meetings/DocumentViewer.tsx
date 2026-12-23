import { graphql } from "react-relay";

import { FullScreenDialog } from "../../components/ui/Dialog";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { resolveApiUrl } from "../../lib/api";
import type { DocumentViewerNoteQuery } from "./__generated__/DocumentViewerNoteQuery.graphql";
import type { DocumentViewerPdfQuery } from "./__generated__/DocumentViewerPdfQuery.graphql";
import type { DocumentViewerTextQuery } from "./__generated__/DocumentViewerTextQuery.graphql";
import Markdown from "./Markdown";

/** Something to read over the whole screen. */
export interface Readable {
  readonly id: string;
  readonly title: string;
  readonly kind: "NOTE" | "DOCUMENT" | "PDF";
}

/** A PDF, document or note over the whole screen. */
export default function DocumentViewer({
  document,
  onClose,
}: {
  document: Readable;
  onClose: () => void;
}) {
  const { id, kind, title } = document;
  return (
    <FullScreenDialog label={title} onClose={onClose}>
      {kind === "PDF" ? (
        <Pdf id={id} title={title} />
      ) : kind === "NOTE" ? (
        <NoteText id={id} />
      ) : (
        <DocumentText id={id} />
      )}
    </FullScreenDialog>
  );
}

/** A PDF in the browser's own viewer, as big as what it is in. */
export function Pdf({ id, title }: { id: string; title: string }) {
  const { documentDownload } =
    useRetryableLazyLoadQuery<DocumentViewerPdfQuery>(
      graphql`
        query DocumentViewerPdfQuery($id: ID!) @throwOnFieldError {
          documentDownload(id: $id) {
            url
          }
        }
      `,
      { id },
      // The link lasts an hour.
      { fetchPolicy: "network-only" },
    );
  return (
    <iframe
      // The browser's own viewer, its sidebar shut and the page as wide as the screen.
      src={`${resolveApiUrl(documentDownload.url)}#navpanes=0&view=FitH`}
      title={title}
      className="size-full border-0 bg-white"
    />
  );
}

function DocumentText({ id }: { id: string }) {
  const { document } = useRetryableLazyLoadQuery<DocumentViewerTextQuery>(
    graphql`
      query DocumentViewerTextQuery($id: ID!) {
        document(id: $id) {
          content
        }
      }
    `,
    { id },
    { fetchPolicy: "store-and-network" },
  );
  return <Page text={document?.content} />;
}

function NoteText({ id }: { id: string }) {
  const { note } = useRetryableLazyLoadQuery<DocumentViewerNoteQuery>(
    graphql`
      query DocumentViewerNoteQuery($id: ID!) {
        note(id: $id) {
          content
        }
      }
    `,
    { id },
    { fetchPolicy: "store-and-network" },
  );
  return <Page text={note?.content} />;
}

function Page({ text }: { text: string | null | undefined }) {
  return (
    <div className="h-full overflow-y-auto bg-surface text-ink">
      <div className="mx-auto max-w-4xl px-8 py-10 text-2xl/relaxed">
        {text == null ? (
          "This has been deleted."
        ) : text.trim() ? (
          <Markdown text={text} />
        ) : (
          "There is nothing written here."
        )}
      </div>
    </div>
  );
}
