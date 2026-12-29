import { useState } from "react";

import { toPlainText } from "@tally/core/markdown";
import DocumentViewer from "../meetings/DocumentViewer";

/** The note the unit has linked to its photos (its rules for them), which it opens. */
export default function SopBanner({
  id,
  title,
  content,
}: {
  id: string;
  title: string;
  content: string;
}) {
  const [open, setOpen] = useState(false);
  const line = toPlainText(content)
    .split("\n")
    .find((l) => l.trim());
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-6 flex w-full cursor-pointer items-center gap-4 rounded-xl border-0 bg-brand/10 px-4 py-3 text-left text-ink hover:bg-brand/15"
      >
        <span className="min-w-0 flex-1">
          <strong className="block truncate">{title}</strong>
          {line && (
            <span className="block truncate text-ink-muted">{line}</span>
          )}
        </span>
        <span className="shrink-0 text-navy underline">Read</span>
      </button>
      {open && (
        <DocumentViewer
          document={{ id, title, kind: "NOTE" }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
