import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeFailure } from '@/photos/addPhoto';
import { uploadPhoto, useUploadsApi, type Asset, type PickedPhoto } from '@/uploads';

import {
  addableAssets,
  assetIdsOf,
  blockingMessage,
  fromAssets,
  photosChanged,
  remainingSlots,
  type AttachmentItem,
} from './logic';

let nextKey = 1;

export type AttachedPhotos = {
  items: AttachmentItem[];
  // How many more may be added.
  remaining: number;
  // The asset IDs to save, in order.
  assetIds: string[];
  // Whether they differ from `saved` (what was last loaded).
  changed: boolean;
  // Why the form can't be saved yet, if its photos are the reason.
  blocking: string | null;
  // Replaces the list with what the owner has (on load).
  reset: (assets: Asset[]) => void;
  // Starts uploading photos picked from the camera, library or Files.
  addPicked: (picked: PickedPhoto[]) => void;
  // Adds ready assets, e.g. from the unit's Photos.
  addAssets: (assets: Asset[]) => void;
  remove: (key: string) => void;
  retry: (key: string) => void;
};

// The photos of a task, piece of equipment or map pin being edited at `locationId`.
// Picked photos upload straight away (for that unit), so saving only sends asset IDs.
export function useAttachedPhotos(locationId: string | null): AttachedPhotos {
  const uploads = useUploadsApi();
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const controllers = useRef(new Map<string, AbortController>());

  // Leaving the form stops any upload still going.
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const c of running.values()) c.abort();
      running.clear();
    };
  }, []);

  const update = useCallback(
    (key: string, change: Partial<AttachmentItem>) =>
      setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...change } : i))),
    [],
  );

  const start = useCallback(
    (key: string, picked: PickedPhoto) => {
      if (!locationId) return;
      const controller = new AbortController();
      controllers.current.set(key, controller);
      update(key, { progress: 0, error: null, retryable: false });
      uploadPhoto(uploads, locationId, picked, {
        signal: controller.signal,
        onProgress: (progress) => update(key, { progress }),
      })
        .then((asset) => update(key, { asset, progress: 1 }))
        .catch((e) => {
          if (controller.signal.aborted) return;
          const { message, retryable } = describeFailure(e);
          update(key, { error: message, retryable });
        })
        .finally(() => controllers.current.delete(key));
    },
    [locationId, update, uploads],
  );

  const reset = useCallback((assets: Asset[]) => {
    setItems(fromAssets(assets));
    setSaved(assets.map((a) => a.id));
  }, []);

  const addPicked = useCallback(
    (picked: PickedPhoto[]) => {
      // As many as fit in the list as last rendered.
      const fitting = picked.slice(0, remainingSlots(items));
      const added: AttachmentItem[] = fitting.map((p) => ({
        key: `upload:${nextKey++}`,
        asset: null,
        picked: p,
        progress: 0,
        error: null,
        retryable: false,
      }));
      setItems((prev) => [...prev, ...added]);
      // Started outside the state update, which React may run twice.
      for (const item of added) start(item.key, item.picked!);
    },
    [items, start],
  );

  const addAssets = useCallback(
    (assets: Asset[]) => setItems((prev) => [...prev, ...fromAssets(addableAssets(prev, assets))]),
    [],
  );

  const remove = useCallback((key: string) => {
    controllers.current.get(key)?.abort();
    controllers.current.delete(key);
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const retry = useCallback(
    (key: string) => {
      const item = items.find((i) => i.key === key);
      if (item?.picked && !item.asset) start(key, item.picked);
    },
    [items, start],
  );

  return useMemo(
    () => ({
      items,
      remaining: remainingSlots(items),
      assetIds: assetIdsOf(items),
      changed: photosChanged(items, saved),
      blocking: blockingMessage(items),
      reset,
      addPicked,
      addAssets,
      remove,
      retry,
    }),
    [items, saved, reset, addPicked, addAssets, remove, retry],
  );
}
