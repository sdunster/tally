import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Party } from '@/parties/types';
import { pickPhotos, uploadPhoto, type PickedPhoto, type PhotoSource, type UploadsApi } from '@/uploads';
import { isRetryable } from '@/uploads/upload';
import { showError } from '@/tasks/confirm';

import { photoRow, type LinkRow } from '../links';
import { POLL_MS, shouldPoll } from '../run';
import type { MeetingDetail, MeetingsApi } from '../types';
import { usePolling } from '../usePolling';
import { draftKey, isDraftKey, type Draft } from './rows';
import { MeetingSession } from './session';

// How long until items that couldn't be added are tried again.
const RETRY_MS = 10_000;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

// Photos on their way to an item (or draft): those still to go, and what went wrong, if it did.
export type PhotoUpload = { left: PickedPhoto[]; error: string | null };

// One meeting's document: the meeting as the API has it, read again while it is on screen,
// and what this member is adding to it. `version` goes up when anything else in the app
// changed a meeting.
export function useMeetingDoc(api: MeetingsApi, id: string, version: number, uploads: UploadsApi) {
  const [meeting, setMeeting] = useState<MeetingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const session = useMemo(() => new MeetingSession(api, id, setMeeting), [api, id]);

  const load = useCallback(
    () =>
      session.load().then(
        (found) => setError(found ? null : 'This meeting has been deleted.'),
        (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the meeting'),
      ),
    [session],
  );
  useEffect(() => {
    load();
  }, [load, version]);
  usePolling(meeting !== null && shouldPoll(meeting.status), load, POLL_MS);
  // Back from a screen opened from here, which may have changed something on the agenda.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) load();
      focusedBefore.current = true;
    }, [load]),
  );

  // Kept in a ref as well, to read what was typed a moment ago.
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const latest = useRef<Draft[]>([]);
  const count = useRef(0);
  const update = useCallback((change: (drafts: Draft[]) => Draft[]) => {
    latest.current = change(latest.current);
    setDrafts(latest.current);
  }, []);
  const draft = useCallback((key: string) => latest.current.find((d) => d.key === key) ?? null, []);
  const editDraft = useCallback(
    (key: string, change: Partial<Draft>) => update((all) => all.map((d) => (d.key === key ? { ...d, ...change } : d))),
    [update],
  );
  const discard = useCallback((key: string) => update((all) => all.filter((d) => d.key !== key)), [update]);

  // A blank item after `after` (an item or a draft; null for the end). Returns its key.
  const newDraft = useCallback(
    (after: string | null): string => {
      const key = draftKey(++count.current);
      update((all) => [
        ...all,
        { key, after, text: '', owner: null, rows: [], status: 'writing', error: null, retry: false },
      ]);
      return key;
    },
    [update],
  );

  // Adds a draft to the meeting. Resolves with the new item's ID, or null if it couldn't be
  // added: it then stays, saying so.
  const commit = useCallback(
    async (key: string): Promise<string | null> => {
      const d = draft(key);
      if (!d || (d.status === 'adding' && !d.rows.length)) return null;
      editDraft(key, { status: 'adding', error: null });
      try {
        const item = await session.add({ text: d.text, owner: d.owner, rows: d.rows }, d.after, key);
        discard(key);
        return item.id;
      } catch (e) {
        editDraft(key, { status: 'failed', error: messageOf(e), retry: isRetryable(e) });
        return null;
      }
    },
    [session, draft, editDraft, discard],
  );

  useEffect(() => {
    const waiting = drafts.filter((d) => d.status === 'failed' && d.retry);
    if (waiting.length === 0) return;
    const timer = setTimeout(() => waiting.forEach((d) => void commit(d.key)), RETRY_MS);
    return () => clearTimeout(timer);
  }, [drafts, commit]);

  // Puts things on an item or a draft, which is then added.
  const attach = useCallback(
    async (place: string, rows: LinkRow[]) => {
      if (isDraftKey(place)) {
        editDraft(place, { rows });
        await commit(place);
        return;
      }
      try {
        await session.attach(place, rows);
      } catch (e) {
        showError('Couldn’t attach it', e);
      }
    },
    [session, editDraft, commit],
  );

  const setOwner = useCallback(
    async (place: string, owner: Party) => {
      const id = session.itemFor(place) ?? place;
      if (isDraftKey(id)) {
        editDraft(id, { owner });
        return;
      }
      try {
        await session.setOwner(id, owner);
      } catch (e) {
        showError('Couldn’t change whose item it is', e);
      }
    },
    [session, editDraft],
  );

  const [photos, setPhotos] = useState<Record<string, PhotoUpload>>({});
  const setUpload = useCallback((place: string, upload: PhotoUpload | null) => {
    setPhotos(({ [place]: _was, ...rest }) => (upload ? { ...rest, [place]: upload } : rest));
  }, []);

  // Sends photos up and puts them on an item, or on a blank draft, which then becomes one.
  const sendPhotos = useCallback(
    async (place: string, locationId: string, picked: PickedPhoto[]) => {
      let left = picked;
      const rows: LinkRow[] = [];
      let failure: unknown = null;
      setUpload(place, { left, error: null });
      if (isDraftKey(place)) editDraft(place, { status: 'adding', error: null });
      for (const photo of picked) {
        try {
          rows.push(photoRow(await uploadPhoto(uploads, locationId, photo)));
          left = left.filter((p) => p !== photo);
          setUpload(place, { left, error: null });
        } catch (e) {
          failure = e;
          break;
        }
      }
      let at = place;
      if (rows.length > 0) {
        if (isDraftKey(place)) {
          editDraft(place, { rows });
          const added = await commit(place);
          if (added) at = added;
        } else await attach(place, rows);
      }
      setUpload(place, null);
      if (left.length > 0) {
        if (at === place && isDraftKey(place)) editDraft(place, { status: 'writing' });
        setUpload(at, { left, error: messageOf(failure) });
      }
    },
    [uploads, attach, commit, editDraft, setUpload],
  );

  // Asks for photos, then sends them. False if none were chosen.
  const addPhotos = useCallback(
    async (place: string, locationId: string, source: PhotoSource, limit: number): Promise<boolean> => {
      try {
        const picked = await pickPhotos(source, {
          limit,
          onRejected: (name, e) => showError(name ? `Couldn’t add ${name}` : 'Couldn’t add a photo', e),
        });
        if (picked.length === 0) return false;
        void sendPhotos(place, locationId, picked);
        return true;
      } catch (e) {
        showError('Couldn’t add the photo', e);
        return false;
      }
    },
    [sendPhotos],
  );

  return {
    meeting,
    error,
    load,
    session,
    drafts,
    draft,
    newDraft,
    editDraft,
    discard,
    commit,
    attach,
    setOwner,
    photos,
    addPhotos,
    sendPhotos,
    dropPhotos: useCallback((place: string) => setUpload(place, null), [setUpload]),
  };
}
