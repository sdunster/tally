import { useRef, useState, type DragEvent } from "react";
import { graphql, useRelayEnvironment } from "react-relay";

import { Button } from "../../components/ui/Button";
import { Muted } from "../../components/ui/Muted";
import { useRetryableLazyLoadQuery } from "../../components/useRetryableLazyLoadQuery";
import { cn } from "../../lib/tw";
import { UploadError } from "../assetUpload";
import { whenText } from "../meetings/time";
import type { MediaPageQuery } from "./__generated__/MediaPageQuery.graphql";
import MediaList from "./MediaList";
import { cardClass } from "./styles";
import { ACCEPT, uploadForChecks } from "./upload";
import { useInstanceId } from "./useInstance";

interface Upload {
  readonly id: number;
  readonly name: string;
  readonly progress: number;
  readonly error?: string;
}

/** Where photos and videos for checks are uploaded, for an AI assistant to add to them. */
export default function MediaPage() {
  const instanceId = useInstanceId();
  const environment = useRelayEnvironment();
  const picker = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);
  const [uploads, setUploads] = useState<readonly Upload[]>([]);
  const [done, setDone] = useState(0);
  const [over, setOver] = useState(false);
  const { readinessMedia } = useRetryableLazyLoadQuery<MediaPageQuery>(
    graphql`
      query MediaPageQuery($instanceId: ID!) @throwOnFieldError {
        readinessMedia(instanceId: $instanceId) {
          id
          fileName
          createdAt
          ...MediaList_media
        }
      }
    `,
    { instanceId },
    { fetchPolicy: "store-and-network", fetchKey: done },
  );

  const update = (id: number, change: Partial<Upload>) =>
    setUploads((all) =>
      all.map((u) => (u.id === id ? { ...u, ...change } : u)),
    );

  async function add(files: readonly File[]) {
    const added = files.map((file) => ({
      file,
      id: nextId.current++,
      name: file.name,
      progress: 0,
    }));
    setUploads((all) => [
      ...all.filter((u) => !u.error),
      ...added.map(({ id, name, progress }) => ({ id, name, progress })),
    ]);
    // One at a time, so a big video isn't slowed by the rest.
    for (const { file, id } of added) {
      try {
        await uploadForChecks(environment, instanceId, file, (progress) =>
          update(id, { progress }),
        );
        setUploads((all) => all.filter((u) => u.id !== id));
        setDone((n) => n + 1);
      } catch (e) {
        update(id, {
          error:
            e instanceof UploadError
              ? e.message
              : `“${file.name}” couldn't be uploaded. Try again.`,
        });
      }
    }
  }

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void add([...e.dataTransfer.files]);
  };

  return (
    <>
      <div
        className={cn(
          cardClass,
          "border-2 border-dashed text-center",
          over && "border-navy",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <p className="mt-0">
          Add photos and videos that show how to do a step. Then tell your AI
          assistant which step each is for.
        </p>
        <Button onClick={() => picker.current?.click()}>Choose files</Button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          aria-label="Photos and videos"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void add(files);
          }}
        />
        <Muted className="mt-3 mb-0 text-sm">
          Photos up to 30 MB, and MP4 or QuickTime videos up to 100 MB.
        </Muted>
      </div>
      <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0" role="status">
        {uploads.map((u) => (
          <li key={u.id}>
            {u.error ? (
              <span className="text-red-700 dark:text-red-400">{u.error}</span>
            ) : (
              <label className="flex items-center gap-3">
                {u.name} <progress value={u.progress} />
              </label>
            )}
          </li>
        ))}
      </ul>

      <h2 className="mt-8 mb-0 text-xl font-semibold">Uploaded</h2>
      {readinessMedia.length === 0 && <p>Nothing has been uploaded yet.</p>}
      <ul className="m-0 flex list-none flex-wrap gap-6 p-0">
        {readinessMedia.map((m) => (
          <li key={m.id} className="max-w-full">
            <MediaList media={[m]} />
            <p className="m-0 max-w-72 truncate">{m.fileName}</p>
            <Muted className="m-0 text-sm">{whenText(m.createdAt)}</Muted>
          </li>
        ))}
      </ul>
    </>
  );
}
