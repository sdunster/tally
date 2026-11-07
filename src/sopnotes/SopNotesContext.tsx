import { useFocusEffect } from 'expo-router';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockNotesApi } from '@/mocks/notes';
import { mockSopNotesApi } from '@/mocks/sopnotes';
import { createNotesApi } from '@/notes/api';
import type { NotesApi } from '@/notes/types';

import { createSopNotesApi } from './api';
import { findSop } from './logic';
import type { SopNote, SopNotesApi, SopPlace } from './types';

// 'loading' until a unit's first answer; 'unavailable' when SESLogin couldn't give one (it may
// not have SOP notes yet), in which case there are simply no SOP notes to show.
export type SopStatus = 'loading' | 'ready' | 'unavailable';

type UnitState = { status: SopStatus; notes: SopNote[] };

type SopNotesContextValue = {
  // The notes API, for Unit Settings, which sits outside the apps' providers (Profile is a modal).
  notesApi: NotesApi;
  units: Record<string, UnitState | undefined>;
  // Re-reads a unit's links. Never rejects: a failure leaves what was known, or marks the unit
  // unavailable if nothing was.
  refresh: (locationId: string) => Promise<void>;
  // Links a note to a place, or unlinks it with null, and updates the unit's links. Rejects
  // with SESLogin's error (e.g. BAD_REQUEST when the note can't be linked).
  set: (locationId: string, place: SopPlace, noteId: string | null) => Promise<void>;
};

const SopNotesContext = createContext<SopNotesContextValue | null>(null);

const NONE: SopNote[] = [];

// Each unit's SOP notes, cached for the session and refreshed by useSopNotes when a screen
// is shown and after a change. It sits above every screen, Profile included, so it waits for a
// sign-in and forgets everything at sign-out. Loading them is never allowed to break a screen.
export function SopNotesProvider({ children }: { children: ReactNode }) {
  const { getAccessToken, status } = useAuth();
  const signedIn = status === 'signedIn';
  const { api, notesApi } = useMemo(() => {
    if (mockAuth) return { api: mockSopNotesApi, notesApi: mockNotesApi };
    const request = createGraphQLRequest(getAccessToken);
    return { api: createSopNotesApi(request) as SopNotesApi, notesApi: createNotesApi(request) };
  }, [getAccessToken]);
  const [units, setUnits] = useState<Record<string, UnitState | undefined>>({});
  const inFlight = useRef(new Map<string, Promise<void>>());

  // Forget everything at sign-out, so the next person never sees the last one's links.
  const [wasSignedIn, setWasSignedIn] = useState(signedIn);
  if (wasSignedIn !== signedIn) {
    setWasSignedIn(signedIn);
    if (!signedIn) setUnits({});
  }
  useEffect(() => {
    if (!signedIn) inFlight.current.clear();
  }, [signedIn]);

  const refresh = useCallback(
    (locationId: string) => {
      const running = inFlight.current.get(locationId);
      if (running) return running;
      // An answer that arrives after sign-out (the request was dropped from inFlight) is ignored.
      const current = () => inFlight.current.get(locationId) === tracked;
      const tracked: Promise<void> = api.list(locationId).then(
        (notes) => {
          if (current()) setUnits((prev) => ({ ...prev, [locationId]: { status: 'ready', notes } }));
        },
        () => {
          if (!current()) return;
          setUnits((prev) =>
            prev[locationId]?.status === 'ready'
              ? prev
              : { ...prev, [locationId]: { status: 'unavailable', notes: NONE } },
          );
        },
      );
      inFlight.current.set(locationId, tracked);
      void tracked.then(() => {
        if (current()) inFlight.current.delete(locationId);
      });
      return tracked;
    },
    [api],
  );

  const set = useCallback(
    async (locationId: string, place: SopPlace, noteId: string | null) => {
      const notes = await api.set(locationId, place, noteId);
      setUnits((prev) => ({ ...prev, [locationId]: { status: 'ready', notes } }));
    },
    [api],
  );

  const value = useMemo(() => ({ notesApi, units, refresh, set }), [notesApi, units, refresh, set]);
  return <SopNotesContext value={value}>{children}</SopNotesContext>;
}

export function useSopNotesContext() {
  const ctx = use(SopNotesContext);
  if (!ctx) throw new Error('useSopNotesContext must be used inside SopNotesProvider');
  return ctx;
}

// A unit's SOP notes (links with their notes), refreshed each time the calling screen is shown.
// `notes` is empty until loaded and when SESLogin can't provide them, so a screen that only
// wants to show them needs no error handling; `status` says which.
export function useSopNotes(locationId: string | null | undefined): {
  notes: SopNote[];
  status: SopStatus;
  refresh: () => Promise<void>;
} {
  const { units, refresh } = useSopNotesContext();
  useFocusEffect(
    useCallback(() => {
      if (locationId) void refresh(locationId);
    }, [locationId, refresh]),
  );
  const state = locationId ? units[locationId] : undefined;
  const reload = useCallback(() => (locationId ? refresh(locationId) : Promise.resolve()), [locationId, refresh]);
  return { notes: state?.notes ?? NONE, status: state?.status ?? 'loading', refresh: reload };
}

// The note linked to one place at a unit, or null when there is none (or none can be loaded).
export function useSopNote(locationId: string | null | undefined, place: SopPlace): SopNote | null {
  const { notes } = useSopNotes(locationId);
  return useMemo(() => findSop(notes, place), [notes, place]);
}
