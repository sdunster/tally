import { deleteItem, getItem, setItem } from '@/auth/storage';

// Whether the member chose "don't ask me again" on the warning before saving, copying or
// sharing a photo. Remembered on this phone, separately for each action, until they log
// out (AuthContext forgets it with the session, so the next member is asked again).

export type PhotoWarning = 'save' | 'copy' | 'share';

const KEYS: Record<PhotoWarning, string> = {
  save: 'tally.photos.skipSaveWarning',
  copy: 'tally.photos.skipCopyWarning',
  share: 'tally.photos.skipShareWarning',
};

// Asks again if the setting can't be read: the warning is the safe default.
export async function isWarningSkipped(warning: PhotoWarning): Promise<boolean> {
  try {
    return (await getItem(KEYS[warning])) === '1';
  } catch {
    return false;
  }
}

export async function skipWarning(warning: PhotoWarning): Promise<void> {
  try {
    await setItem(KEYS[warning], '1');
  } catch {
    // Not remembered: they'll be asked again next time.
  }
}

export async function forgetPhotoWarnings(): Promise<void> {
  await Promise.all(Object.values(KEYS).map((key) => deleteItem(key).catch(() => {})));
}
