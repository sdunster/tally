import { quietButton } from "../meetings/styles";
import { isBusy, type PhotoUpload } from "./PhotoUploads";
import { plural } from "./stream";

function statusText({ status, progress }: PhotoUpload): string {
  return status === "waiting"
    ? "Waiting"
    : status === "uploading"
      ? `${Math.round(progress * 100)}%`
      : "Saving";
}

/** The photos being added, and those that couldn't be, above the unit's photos. */
export default function PendingUploads({
  uploads,
  onRetry,
  onDismiss,
}: {
  uploads: readonly PhotoUpload[];
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  if (uploads.length === 0) return null;
  const busy = uploads.filter(isBusy);
  const failed = uploads.filter((u) => !isBusy(u));
  return (
    <section
      aria-label="Photos being added"
      className="mb-6 rounded-xl border border-line p-4"
    >
      {busy.length > 0 && (
        <>
          <h2 role="status" className="m-0 mb-2 text-base font-semibold">
            Adding {plural(busy.length, "photo")}…
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
            {busy.map((u) => (
              <li
                key={u.id}
                className="relative size-20 overflow-hidden rounded bg-surface-sunken"
              >
                <img
                  src={u.photo.previewUrl}
                  alt={u.photo.file.name}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-xs font-semibold text-white">
                  {statusText(u)}
                </span>
                {u.status === "uploading" && (
                  <span
                    className="absolute bottom-0 left-0 h-0.5 bg-white"
                    style={{ width: `${u.progress * 100}%` }}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {failed.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 not-first:mt-4">
          {failed.map((u) => (
            <li key={u.id} className="flex items-center gap-3">
              <img
                src={u.photo.previewUrl}
                alt={u.photo.file.name}
                className="size-12 shrink-0 rounded bg-surface-sunken object-cover"
              />
              <span
                role="alert"
                className="min-w-0 flex-1 break-words text-red-700 dark:text-red-400"
              >
                {u.error}
              </span>
              {u.retryable && (
                <button
                  type="button"
                  className={quietButton}
                  onClick={() => onRetry(u.id)}
                >
                  Try again
                </button>
              )}
              <button
                type="button"
                className={quietButton}
                onClick={() => onDismiss(u.id)}
              >
                Dismiss
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
