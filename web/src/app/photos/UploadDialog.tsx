import type { Chosen } from "./choose";
import ConfirmDialog from "./ConfirmDialog";
import { plural } from "./stream";

/** As many as are worth showing: each is the whole file, not a thumbnail. */
const MAX_PREVIEWS = 12;

/** Asks before uploading what was dropped or pasted, which may have been by accident. */
export default function UploadDialog({
  chosen: { photos, refused },
  unitName,
  onUpload,
  onCancel,
}: {
  chosen: Chosen;
  unitName: string;
  onUpload: () => void;
  onCancel: () => void;
}) {
  const one = photos.length === 1;
  const title = one ? "Upload this photo?" : `Upload ${photos.length} photos?`;
  const more = photos.length - MAX_PREVIEWS;
  return (
    <ConfirmDialog
      title={title}
      onCancel={onCancel}
      onDone={onUpload}
      choices={[
        { label: `Upload ${plural(photos.length, "photo")}`, run: () => {} },
      ]}
    >
      <p className="m-0">
        {one ? "It" : "They"} will be <strong>shared with {unitName}</strong>.
        Everyone in the unit will be able to see and download{" "}
        {one ? "it" : "them"} for 30 days.
      </p>
      <ul className="m-0 grid list-none grid-cols-4 gap-1 p-0 sm:grid-cols-6">
        {photos.slice(0, MAX_PREVIEWS).map(({ file, previewUrl }) => (
          <li key={previewUrl}>
            <img
              src={previewUrl}
              alt={file.name}
              title={file.name}
              decoding="async"
              className="aspect-square w-full rounded bg-surface-sunken object-cover"
            />
          </li>
        ))}
      </ul>
      {more > 0 && <p className="m-0 text-ink-muted">and {more} more</p>}
      <Refused reasons={refused} />
    </ConfirmDialog>
  );
}

/** The files that were left out, and why. */
export function Refused({ reasons }: { reasons: readonly string[] }) {
  if (reasons.length === 0) return null;
  return (
    <div className="text-sm">
      <p className="m-0 font-semibold">
        {plural(reasons.length, "file")} won't be uploaded:
      </p>
      <ul className="m-0 mt-1 max-h-32 overflow-y-auto pl-5">
        {reasons.map((reason, i) => (
          <li key={i} className="break-words">
            {reason}
          </li>
        ))}
      </ul>
    </div>
  );
}
