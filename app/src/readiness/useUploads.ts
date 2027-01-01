import { useCallback, useRef, useState } from 'react';

import type { ProblemMedia, ReadinessApi } from './types';

export type UploadState = { progress: number } | { error: string };

// Uploads a check's photos and videos as soon as they're added, so that submitting at the
// end is quick. `onUploaded` hears each one's asset ID.
export function useUploads(api: ReadinessApi, onUploaded: (key: string, assetId: string) => void) {
  const [states, setStates] = useState<Record<string, UploadState>>({});
  const running = useRef(new Map<string, Promise<string>>());

  // Starts it, or joins the upload already going. Rejects if it fails.
  const upload = useCallback(
    (instanceId: string, media: ProblemMedia): Promise<string> => {
      if (media.assetId) return Promise.resolve(media.assetId);
      const going = running.current.get(media.key);
      if (going) return going;
      const set = (state: UploadState) => setStates((all) => ({ ...all, [media.key]: state }));
      set({ progress: 0 });
      const started = api
        .upload(instanceId, media, (progress) => set({ progress }))
        .then(
          (assetId) => {
            set({ progress: 1 });
            onUploaded(media.key, assetId);
            return assetId;
          },
          (e: unknown) => {
            // Forgotten, so the next try starts again.
            running.current.delete(media.key);
            set({ error: e instanceof Error ? e.message : 'It couldn’t be uploaded.' });
            throw e;
          },
        );
      running.current.set(media.key, started);
      return started;
    },
    [api, onUploaded],
  );

  return { states, upload };
}
