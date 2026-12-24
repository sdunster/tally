import { useEffect, useRef, useState } from "react";
import { graphql } from "react-relay";
import { Link, useParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { FullScreenDialog } from "../../components/ui/Dialog";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { outlineButton, primaryButton, quietButton } from "../meetings/styles";
import { nowSeconds, whenText } from "../meetings/time";
import NotFound from "../NotFound";
import type { PhotosPageQuery } from "./__generated__/PhotosPageQuery.graphql";
import { ACCEPT, choosePhotos, release, type Chosen } from "./choose";
import ConfirmDialog from "./ConfirmDialog";
import { downloadPhoto, isWarningSkipped, skipWarning } from "./download";
import PendingUploads from "./PendingUploads";
import PhotoGrid from "./PhotoGrid";
import { PhotoSlides } from "./PhotoSlides";
import { readPage } from "./readPhotos";
import SopBanner from "./SopBanner";
import { expiresText, remainingText, type Photo } from "./stream";
import UploadDialog, { Refused } from "./UploadDialog";
import { useIncomingFiles } from "./useIncomingFiles";
import { PAGE_SIZE, usePhotoStream } from "./usePhotoStream";
import { usePhotoUploads } from "./usePhotoUploads";

/** A unit's photos: the last 30 days of them, and adding more from this computer. */
export default function PhotosPage() {
  const { unitId = "" } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  if (!unit) return <NotFound />;
  return <Photos key={unitId} unitId={unitId} unitName={unit.name} />;
}

/** What is being asked about: photos to upload, hide or download. */
type Asking =
  | { readonly kind: "upload"; readonly chosen: Chosen }
  | { readonly kind: "hide" | "download"; readonly photos: readonly Photo[] };

function Photos({ unitId, unitName }: { unitId: string; unitName: string }) {
  const { tallyLocation, tallyViewer } =
    useRetryableLazyLoadQuery<PhotosPageQuery>(
      graphql`
        query PhotosPageQuery($unitId: ID!, $first: Int!) @throwOnFieldError {
          tallyViewer {
            member {
              id
            }
          }
          tallyLocation(id: $unitId) {
            photoUploadsRemainingToday
            members {
              personId
              name
            }
            sopNotes {
              place
              note {
                id
                title
                content
              }
            }
            photos(first: $first) {
              ...readPhotos_photos
            }
          }
        }
      `,
      { unitId, first: PAGE_SIZE },
      { fetchPolicy: "network-only" },
    );
  const stream = usePhotoStream(
    unitId,
    readPage(tallyLocation.photos),
    tallyLocation.photoUploadsRemainingToday,
  );
  const { photos, remaining } = stream;
  const [uploads] = usePhotoUploads();
  const fileInput = useRef<HTMLInputElement>(null);

  const [shownId, setShownId] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [refused, setRefused] = useState<readonly string[]>([]);
  // The photos selected, or null when not selecting.
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  // Where a Shift-click selects from.
  const [selectedLast, setSelectedLast] = useState<string | null>(null);

  // Photos can leave the page while they're selected.
  const selected = photos.filter((p) => selection?.has(p.id));

  /** The photos among `files`, as many as the unit can still add today. */
  const choose = async (files: readonly File[]): Promise<Chosen> => {
    const chosen = await choosePhotos(files);
    const over = chosen.photos.slice(remaining);
    release(over);
    return {
      photos: chosen.photos.slice(0, remaining),
      refused: [
        ...chosen.refused,
        ...over.map(
          ({ file }) =>
            `“${file.name}” is more than the unit can add today (100 photos a day).`,
        ),
      ],
    };
  };

  const addPicked = async (files: readonly File[]) => {
    const chosen = await choose(files);
    setRefused(chosen.refused);
    uploads.add(unitId, chosen.photos);
  };

  const dragging = useIncomingFiles(async (files) => {
    const chosen = await choose(files);
    if (chosen.photos.length > 0) setAsking({ kind: "upload", chosen });
    else setRefused(chosen.refused);
  });

  const press = (id: string, range: boolean) => {
    if (!selection) {
      show(id);
      return;
    }
    const next = new Set(selection);
    const from = photos.findIndex((p) => p.id === selectedLast);
    const to = photos.findIndex((p) => p.id === id);
    if (range && from >= 0) {
      for (const p of photos.slice(Math.min(from, to), Math.max(from, to) + 1))
        next.add(p.id);
    } else if (!next.delete(id)) next.add(id);
    setSelection(next);
    setSelectedLast(id);
  };

  const show = (id: string) => {
    setShownId(id);
    // More of them before the member runs out.
    if (photos.findIndex((p) => p.id === id) >= photos.length - 5)
      void stream.loadMore();
  };

  const hide = async (asked: readonly Photo[]) => {
    // Trying again after some couldn't be hidden, only those are still here.
    const hiding = asked.filter((a) => photos.some((p) => p.id === a.id));
    for (const [i, photo] of hiding.entries()) {
      setProgress(`Hiding ${i + 1} of ${hiding.length}…`);
      await stream.hide(photo.id);
      if (photo.id === shownId) {
        const at = photos.findIndex((p) => p.id === photo.id);
        setShownId((photos[at + 1] ?? photos[at - 1])?.id ?? null);
      }
      stream.remove(photo.id);
    }
    setSelection(null);
  };

  const download = async (saving: readonly Photo[]) => {
    for (const [i, photo] of saving.entries()) {
      setProgress(`Downloading ${i + 1} of ${saving.length}…`);
      await downloadPhoto(photo);
    }
    setSelection(null);
  };

  const names = new Map(tallyLocation.members.map((m) => [m.personId, m.name]));
  const addedBy = (personId: string | null | undefined) =>
    personId && personId === tallyViewer.member?.id
      ? "you"
      : ((personId && names.get(personId)) ?? "a member");

  const sop = tallyLocation.sopNotes.find((n) => n.place === "PHOTOS");
  const notice = remainingText(remaining);
  const shown = photos.some((p) => p.id === shownId);

  return (
    <div className="mx-auto max-w-7xl">
      <nav className="mb-2 text-sm">
        <Link to="/app" className="text-ink-muted no-underline hover:underline">
          {unitName}
        </Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 font-title text-3xl text-navy">Photos</h1>
          <Muted className="mt-1 mb-0">
            Everyone in the unit can see these photos. They are kept for 30
            days.
          </Muted>
        </div>
        <div className="flex gap-2">
          {photos.length > 0 && !selection && (
            <button
              type="button"
              className={outlineButton}
              onClick={() => {
                setSelection(new Set());
                setSelectedLast(null);
              }}
            >
              Select
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={ACCEPT}
            aria-label="Photos to add"
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              // So that choosing the same ones again counts as a change.
              e.target.value = "";
              void addPicked(files);
            }}
          />
          <button
            type="button"
            className={primaryButton}
            disabled={remaining === 0}
            onClick={() => fileInput.current?.click()}
          >
            Add photos
          </button>
        </div>
      </div>

      {sop && (
        <SopBanner
          id={sop.note.id}
          title={sop.note.title}
          content={sop.note.content}
        />
      )}
      {notice && (
        <p role="status" className="m-0 mb-6 text-ink-muted">
          {notice}
        </p>
      )}
      {refused.length > 0 && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-4 rounded-xl border border-line p-4"
        >
          <div className="min-w-0 flex-1">
            <Refused reasons={refused} />
          </div>
          <button
            type="button"
            className={quietButton}
            onClick={() => setRefused([])}
          >
            Dismiss
          </button>
        </div>
      )}
      <PendingUploads
        uploads={stream.uploads}
        onRetry={(id) => uploads.retry(id)}
        onDismiss={(id) => uploads.dismiss(id)}
      />

      {photos.length === 0 ? (
        <Muted className="rounded-2xl border-2 border-dashed border-line px-6 py-16 text-center">
          No photos in the last 30 days. Drag some here, or choose Add photos.
        </Muted>
      ) : (
        <PhotoGrid photos={photos} selection={selection} onPress={press} />
      )}
      {stream.hasMore && (
        <LoadMore
          // Watched afresh once more have loaded, as it may still be in view.
          key={photos.length}
          loading={stream.loadingMore}
          failed={stream.loadFailed}
          onLoad={() => void stream.loadMore()}
        />
      )}

      {selection && (
        <div
          role="toolbar"
          aria-label="Selected photos"
          className="sticky bottom-4 z-10 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2 shadow-xl"
        >
          <span role="status" className="mr-2">
            {selected.length === 0
              ? "Select photos"
              : `${selected.length} selected`}
          </span>
          <button
            type="button"
            className={outlineButton}
            disabled={selected.length === 0}
            onClick={() => setAsking({ kind: "download", photos: selected })}
          >
            Download
          </button>
          <button
            type="button"
            className={outlineButton}
            disabled={selected.length === 0}
            onClick={() => setAsking({ kind: "hide", photos: selected })}
          >
            Delete
          </button>
          <button
            type="button"
            className={quietButton}
            onClick={() => setSelection(null)}
          >
            Cancel
          </button>
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
          <div className="flex size-full flex-col items-center justify-center rounded-3xl border-4 border-dashed border-white/80 text-center text-white">
            <p className="m-0 text-3xl font-semibold">
              Drop photos to add them to {unitName}
            </p>
            <p className="mt-2 mb-0 text-lg">
              You'll be asked to confirm before they're uploaded.
            </p>
          </div>
        </div>
      )}

      {shown && shownId && (
        <FullScreenDialog
          label={`${unitName} photos`}
          onClose={() => setShownId(null)}
        >
          <PhotoSlides
            photos={photos}
            shownId={shownId}
            onShow={show}
            details={(p) => (
              <div className="text-sm text-white/75">
                {p.takenAt && <div>Taken {whenText(p.takenAt)}</div>}
                <div>
                  Added {whenText(p.createdAt)} by {addedBy(p.createdBy)}
                </div>
                <div>{expiresText(p.expiresAt, nowSeconds())}</div>
              </div>
            )}
            action={(p) =>
              (["download", "hide"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="cursor-pointer rounded-full border border-white/50 px-4 py-1 hover:bg-white/15"
                  onClick={() => setAsking({ kind, photos: [p] })}
                >
                  {kind === "hide" ? "Delete" : "Download"}
                </button>
              ))
            }
          />
        </FullScreenDialog>
      )}

      {asking?.kind === "upload" && (
        <UploadDialog
          chosen={asking.chosen}
          unitName={unitName}
          onUpload={() => {
            uploads.add(unitId, asking.chosen.photos);
            setAsking(null);
          }}
          onCancel={() => {
            release(asking.chosen.photos);
            setAsking(null);
          }}
        />
      )}
      {asking?.kind === "hide" && (
        <HideDialog
          count={asking.photos.length}
          progress={progress}
          onHide={() => hide(asking.photos)}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.kind === "download" && (
        <DownloadDialog
          count={asking.photos.length}
          progress={progress}
          onDownload={() => download(asking.photos)}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

/** Loads the next photos when it comes into view, or is pressed. */
function LoadMore({
  loading,
  failed,
  onLoad,
}: {
  loading: boolean;
  failed: boolean;
  onLoad: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === "undefined") return;
    const button = ref.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) button.click();
      },
      { rootMargin: "600px" },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="mt-8 text-center">
      {failed && (
        <p role="alert" className="mt-0 mb-2">
          Older photos couldn't be loaded.
        </p>
      )}
      <button
        ref={ref}
        type="button"
        disabled={loading}
        onClick={onLoad}
        className={outlineButton}
      >
        {loading ? "Loading…" : failed ? "Try again" : "Show older photos"}
      </button>
    </div>
  );
}

function HideDialog({
  count,
  progress,
  onHide,
  onClose,
}: {
  count: number;
  progress: string | null;
  onHide: () => Promise<void>;
  onClose: () => void;
}) {
  const one = count === 1;
  return (
    <ConfirmDialog
      title={
        one
          ? "Hide this photo for everyone?"
          : `Hide ${count} photos for everyone?`
      }
      progress={progress}
      onCancel={onClose}
      onDone={onClose}
      choices={[
        {
          label: one ? "Hide photo" : `Hide ${count} photos`,
          variant: "danger",
          run: onHide,
        },
      ]}
    >
      <p className="m-0">
        {one ? "It" : "They"} will be deleted after 7 days. This can't be
        undone.
      </p>
    </ConfirmDialog>
  );
}

function DownloadDialog({
  count,
  progress,
  onDownload,
  onClose,
}: {
  count: number;
  progress: string | null;
  onDownload: () => Promise<void>;
  onClose: () => void;
}) {
  const one = count === 1;
  // As it was on opening: it changes just before the dialog closes.
  const [skipped] = useState(isWarningSkipped);
  return (
    <ConfirmDialog
      title={one ? "Download photo?" : `Download ${count} photos?`}
      progress={progress}
      onCancel={onClose}
      onDone={onClose}
      choices={
        skipped
          ? [{ label: "Download", run: onDownload }]
          : [
              {
                label: "Download, don't warn me again",
                variant: "secondary",
                run: () => {
                  skipWarning();
                  return onDownload();
                },
              },
              { label: "I understand, download", run: onDownload },
            ]
      }
    >
      <p className="m-0">
        {skipped
          ? `${one ? "It" : "They"} will be saved to this computer.`
          : `Only download ${one ? "this photo" : "these photos"} if you understand NSW SES and your unit's rules and procedures for sharing photos. If in doubt, ask unit management.`}
      </p>
    </ConfirmDialog>
  );
}
