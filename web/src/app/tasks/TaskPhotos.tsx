import { useRef, useState } from "react";
import { graphql, useRelayEnvironment } from "react-relay";

import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { resolveApiUrl } from "../../lib/api";
import { mutate } from "../../lib/mutate";
import { cn } from "../../lib/tw";
import { PhotoViewer } from "../meetings/PhotoViewer";
import { errorText } from "../meetings/session";
import { outlineButton } from "../meetings/styles";
import { uploadPhoto, type Uploader } from "../meetings/uploads";
import type { TaskPhotosStreamQuery } from "./__generated__/TaskPhotosStreamQuery.graphql";
import { MAX_ATTACHED, type PhotoItem } from "./attachments";

type Change = (change: (photos: readonly PhotoItem[]) => PhotoItem[]) => void;

/** The photos on the task's form: from this computer, or the unit's Photos. */
export default function TaskPhotos({
  unitId,
  photos,
  onChange,
}: {
  unitId: string;
  photos: readonly PhotoItem[];
  onChange: Change;
}) {
  const environment = useRelayEnvironment();
  const input = useRef<HTMLInputElement>(null);
  const [choosing, setChoosing] = useState(false);
  const room = MAX_ATTACHED - photos.length;

  const start = async (key: string, file: File) => {
    const uploader: Uploader = {
      unitId,
      mutate: (mutation, variables, config) =>
        mutate(environment, mutation, variables, config),
    };
    const update = (change: Partial<PhotoItem>) =>
      onChange((now) =>
        now.map((p) => (p.key === key ? { ...p, ...change } : p)),
      );
    update({ error: undefined });
    try {
      update({ id: await uploadPhoto(uploader, file) });
    } catch (error) {
      update({ error: errorText(error) });
    }
  };

  const addFiles = (files: File[]) => {
    // Shown from this computer, as the API may not have made its own sizes yet.
    const added = files.slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      return { key: url, id: null, thumbUrl: url, fullUrl: url, file };
    });
    onChange((now) => [...now, ...added]);
    for (const { key, file } of added) void start(key, file);
  };

  return (
    <div className="flex flex-col gap-3">
      <PhotoStrip
        photos={photos}
        onRemove={(key) => onChange((now) => now.filter((p) => p.key !== key))}
        onRetry={(p) => p.file && void start(p.key, p.file)}
      />
      {room > 0 ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={outlineButton}
            onClick={() => input.current?.click()}
          >
            Upload photos…
          </button>
          <button
            type="button"
            aria-expanded={choosing}
            className={outlineButton}
            onClick={() => setChoosing((c) => !c)}
          >
            {choosing ? "Hide the unit’s photos" : "Choose from the unit’s"}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addFiles([...(e.target.files ?? [])]);
              // So that the same one can be chosen again.
              e.target.value = "";
            }}
          />
        </div>
      ) : (
        <span className="text-sm text-ink-muted">
          That’s the most photos a task can have.
        </span>
      )}
      {choosing && room > 0 && (
        <Stream
          unitId={unitId}
          attached={new Set(photos.map((p) => p.id))}
          onPick={(photo) => onChange((now) => [...now, photo])}
        />
      )}
    </div>
  );
}

/** The unit's recent photos, of which one is added by a click. */
function Stream({
  unitId,
  attached,
  onPick,
}: {
  unitId: string;
  attached: ReadonlySet<string | null>;
  onPick: (photo: PhotoItem) => void;
}) {
  const { tallyLocation } = useRetryableLazyLoadQuery<TaskPhotosStreamQuery>(
    graphql`
      query TaskPhotosStreamQuery($unitId: ID!) {
        tallyLocation(id: $unitId) {
          photos(first: 60) {
            nodes {
              asset {
                id
                thumbUrl: url(variant: THUMB)
                # Shown once it is on the form.
                # eslint-disable-next-line relay/unused-fields
                fullUrl: url(variant: FULL)
              }
            }
          }
        }
      }
    `,
    { unitId },
    { fetchPolicy: "store-and-network" },
  );
  const photos = tallyLocation.photos.nodes
    .map((n) => n.asset)
    .filter((a) => !attached.has(a.id));
  if (photos.length === 0)
    return (
      <p className="m-0 text-ink-muted">
        No {attached.size > 0 && "other "}photos in the last 30 days.
      </p>
    );
  return (
    <ul className="m-0 grid max-h-72 list-none grid-cols-4 gap-2 overflow-y-auto p-0 sm:grid-cols-5">
      {photos.map((a, i) => (
        <li key={a.id}>
          <button
            type="button"
            aria-label={`Add photo ${i + 1}`}
            onClick={() => onPick({ ...a, key: a.id })}
            className="block aspect-square w-full cursor-pointer overflow-hidden rounded-lg border-2 border-transparent bg-surface-sunken p-0 hover:border-navy"
          >
            {a.thumbUrl && (
              <img
                src={resolveApiUrl(a.thumbUrl)}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Photos in a row, each opening over the whole screen. */
export function PhotoStrip({
  photos,
  onRemove,
  onRetry,
}: {
  photos: readonly PhotoItem[];
  onRemove?: (key: string) => void;
  onRetry?: (photo: PhotoItem) => void;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const failed = photos.filter((p) => p.error);
  return (
    <>
      <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
        {photos.map((p, i) => (
          <li key={p.key} className="relative size-24">
            <button
              type="button"
              aria-label={`Photo ${i + 1}`}
              onClick={() => setViewing(i)}
              className="size-full cursor-pointer overflow-hidden rounded-lg bg-surface-sunken p-0"
            >
              {p.thumbUrl && (
                <img
                  src={resolveApiUrl(p.thumbUrl)}
                  alt=""
                  className={cn(
                    "size-full object-cover",
                    !p.id && "opacity-50",
                  )}
                />
              )}
            </button>
            {!p.id &&
              (p.error ? (
                <button
                  type="button"
                  onClick={() => onRetry?.(p)}
                  className="absolute inset-x-1 bottom-1 cursor-pointer rounded bg-red-700 px-1 text-sm text-white"
                >
                  Try again
                </button>
              ) : (
                <span className="absolute inset-x-1 bottom-1 rounded bg-black/70 px-1 text-center text-sm text-white">
                  Uploading…
                </span>
              ))}
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove photo ${i + 1}`}
                onClick={() => onRemove(p.key)}
                className="absolute -top-2 -right-2 size-7 cursor-pointer rounded-full border border-line bg-surface text-lg/none text-ink shadow hover:bg-surface-raised"
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {failed.map((p) => (
        <p
          key={p.key}
          role="alert"
          className="m-0 text-sm text-red-700 dark:text-red-400"
        >
          {p.error}
        </p>
      ))}
      {viewing !== null && (
        <PhotoViewer
          label="Photos"
          photos={photos.map((p) => ({ ...p, id: p.key }))}
          initial={viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </>
  );
}
