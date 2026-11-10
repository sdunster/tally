import { useCallback, useMemo, useState } from 'react';

import {
  fromLinked,
  linksChanged,
  noteIdsOf,
  remainingSlots,
  shownLinks,
  withAdded,
  withoutLink,
  withTitles,
} from './logic';
import type { LinkedNote } from './types';

export type LinkedNotesState = {
  // The linked notes to show, in order. Ones deleted since are left out.
  notes: LinkedNote[];
  // How many more may be linked.
  remaining: number;
  // The note IDs to save, in order, deleted notes' included so a save doesn't drop them.
  noteIds: string[];
  // Whether they differ from what the item had when loaded.
  changed: boolean;
  // Replaces the links with what the item has (on load).
  reset: (noteIds: string[], notes: LinkedNote[]) => void;
  add: (notes: LinkedNote[]) => void;
  remove: (id: string) => void;
  // Updates titles (and hides deleted notes) from the unit's notes.
  refresh: (unitNotes: LinkedNote[]) => void;
};

type Links = { items: ReturnType<typeof fromLinked>; saved: string[] };

// The notes linked from a task or map pin being edited. Linking and unlinking only change
// this list; the link is saved with the item, and the notes themselves are never touched.
export function useLinkedNotes(): LinkedNotesState {
  const [state, setState] = useState<Links>({ items: [], saved: [] });

  const reset = useCallback(
    (noteIds: string[], notes: LinkedNote[]) => setState({ items: fromLinked(noteIds, notes), saved: noteIds }),
    [],
  );
  const add = useCallback(
    (notes: LinkedNote[]) => setState((prev) => ({ ...prev, items: withAdded(prev.items, notes) })),
    [],
  );
  const remove = useCallback((id: string) => setState((prev) => ({ ...prev, items: withoutLink(prev.items, id) })), []);
  const refresh = useCallback(
    (unitNotes: LinkedNote[]) => setState((prev) => ({ ...prev, items: withTitles(prev.items, unitNotes) })),
    [],
  );

  const { items, saved } = state;
  return useMemo(
    () => ({
      notes: shownLinks(items),
      remaining: remainingSlots(items),
      noteIds: noteIdsOf(items),
      changed: linksChanged(items, saved),
      reset,
      add,
      remove,
      refresh,
    }),
    [items, saved, reset, add, remove, refresh],
  );
}
