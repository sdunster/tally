import { confirm, showError } from '@/tasks/confirm';

import type { BatchCallbacks } from './savePhoto';

// Hides the selection for everyone once the member confirms, as the viewer does for one photo.
// Each photo leaves the stream as it goes, so if one fails only the rest stay selected.
export function confirmAndHidePhotos(
  ids: string[],
  hide: (id: string) => Promise<void>,
  { onBusy, onDone }: BatchCallbacks = {},
) {
  const single = ids.length === 1;
  confirm(
    single ? 'Hide this photo for everyone?' : `Hide ${ids.length} photos for everyone?`,
    `${single ? 'It' : 'They'} will be deleted after 7 days. This can’t be undone.`,
    single ? 'Hide photo' : `Hide ${ids.length} photos`,
    async () => {
      try {
        for (const [index, id] of ids.entries()) {
          onBusy?.(`Hiding ${index + 1} of ${ids.length}…`);
          await hide(id);
        }
        onDone?.();
      } catch (e) {
        showError(single ? 'Couldn’t hide the photo' : 'Couldn’t hide all the photos', e);
      } finally {
        onBusy?.(null);
      }
    },
    true,
  );
}
