import { graphql } from "react-relay";
import type { Environment } from "relay-runtime";

import { errorCode, MutationFieldError } from "../../lib/relayErrors";
import { commit, uploadAsset, UploadError } from "../assetUpload";
import type { PhotoUploadsCreateMutation } from "./__generated__/PhotoUploadsCreateMutation.graphql";
import { prepare, release, type ChosenPhoto } from "./choose";
import { readPhoto } from "./readPhotos";
import type { Photo } from "./stream";

/** A photo on its way to a unit's photos, or one that didn't get there. */
export interface PhotoUpload {
  readonly id: string;
  readonly unitId: string;
  readonly photo: ChosenPhoto;
  readonly status: "waiting" | "uploading" | "saving" | "failed";
  /** 0 to 1, while uploading. */
  readonly progress: number;
  /** Set once the file is up, so that trying again doesn't upload it again. */
  readonly assetId?: string;
  readonly error?: string;
  readonly retryable?: boolean;
}

export const isBusy = (u: PhotoUpload) => u.status !== "failed";

type Added = (unitId: string, photo: Photo) => void;

/** What went wrong, and whether trying again could help. */
function describe(error: unknown): Pick<PhotoUpload, "error" | "retryable"> {
  if (error instanceof UploadError)
    return { error: error.message, retryable: error.retryable };
  if (error instanceof MutationFieldError) {
    const code = errorCode(error);
    return {
      // The API words these for members ("This unit has added 100 photos today…").
      error: error.message,
      retryable: code !== "FORBIDDEN" && code !== "RATE_LIMITED",
    };
  }
  return {
    error: "That photo couldn't be added. Check your connection and try again.",
    retryable: true,
  };
}

/**
 * The photos being added, one at a time in the order they were chosen. It outlives the
 * photos page, so that adding carries on while the member looks at something else.
 */
export class PhotoUploads {
  private readonly environment: Environment;
  private uploads: readonly PhotoUpload[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly addedListeners = new Set<Added>();
  private running = false;
  private nextId = 1;

  constructor(environment: Environment) {
    this.environment = environment;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly current = () => this.uploads;

  /** Calls `listener` with each photo once it is one of the unit's. */
  onAdded(listener: Added): () => void {
    this.addedListeners.add(listener);
    return () => this.addedListeners.delete(listener);
  }

  add(unitId: string, photos: readonly ChosenPhoto[]) {
    this.set([
      ...this.uploads,
      ...photos.map((photo): PhotoUpload => ({
        id: String(this.nextId++),
        unitId,
        photo,
        status: "waiting",
        progress: 0,
      })),
    ]);
    void this.run();
  }

  retry(id: string) {
    this.patch(id, { status: "waiting", error: undefined });
    void this.run();
  }

  /** Forget one that failed. */
  dismiss(id: string) {
    release(this.uploads.filter((u) => u.id === id).map((u) => u.photo));
    this.set(this.uploads.filter((u) => u.id !== id));
  }

  private set(uploads: readonly PhotoUpload[]) {
    this.uploads = uploads;
    for (const listener of this.listeners) listener();
  }

  private patch(id: string, changes: Partial<PhotoUpload>) {
    this.set(this.uploads.map((u) => (u.id === id ? { ...u, ...changes } : u)));
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    for (;;) {
      const next = this.uploads.find((u) => u.status === "waiting");
      if (!next) break;
      try {
        const photo = await this.upload(next);
        this.dismiss(next.id);
        for (const added of this.addedListeners) added(next.unitId, photo);
      } catch (error) {
        console.warn("Couldn't add a photo", error);
        this.patch(next.id, { status: "failed", ...describe(error) });
      }
    }
    this.running = false;
  }

  private async upload(upload: PhotoUpload): Promise<Photo> {
    const { id, unitId, photo } = upload;
    let { assetId } = upload;
    if (!assetId) {
      this.patch(id, { status: "uploading", progress: 0 });
      assetId = await uploadAsset(
        this.environment,
        unitId,
        await prepare(photo),
        (progress) => this.patch(id, { progress }),
      );
    }
    this.patch(id, { status: "saving", assetId });
    const { createPhoto } = await commit<PhotoUploadsCreateMutation>(
      this.environment,
      graphql`
        mutation PhotoUploadsCreateMutation($unitId: ID!, $assetId: ID!) {
          createPhoto(locationId: $unitId, assetId: $assetId) {
            ...readPhotos_photo
          }
        }
      `,
      { unitId, assetId },
    );
    return readPhoto(createPhoto);
  }
}
