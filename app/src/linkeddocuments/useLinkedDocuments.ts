import { useCallback, useMemo, useState } from 'react';

import { fromLinked, idsChanged, shownDocuments, withAdded, withLatest, type DocumentLinkItem } from './logic';
import type { LinkedDocument } from './types';

export type LinkedDocumentsState = {
  // The linked documents to show, in order. Ones deleted since are left out.
  documents: LinkedDocument[];
  // The IDs to save, in order, deleted ones' included so a save doesn't drop them.
  documentIds: string[];
  // Whether they differ from what the item had when loaded.
  changed: boolean;
  reset: (documentIds: string[], documents: LinkedDocument[]) => void;
  // Adds up to `room` of them.
  add: (documents: LinkedDocument[], room: number) => void;
  remove: (id: string) => void;
  refresh: (unitDocuments: LinkedDocument[]) => void;
};

type Links = { items: DocumentLinkItem[]; saved: string[] };

// The documents linked from an item being edited. The links save with the item; the
// documents themselves are never touched.
export function useLinkedDocuments(): LinkedDocumentsState {
  const [state, setState] = useState<Links>({ items: [], saved: [] });

  const reset = useCallback(
    (ids: string[], documents: LinkedDocument[]) => setState({ items: fromLinked(ids, documents), saved: ids }),
    [],
  );
  const add = useCallback(
    (documents: LinkedDocument[], room: number) =>
      setState((prev) => ({ ...prev, items: withAdded(prev.items, documents, room) })),
    [],
  );
  const remove = useCallback(
    (id: string) => setState((prev) => ({ ...prev, items: prev.items.filter((i) => i.id !== id) })),
    [],
  );
  const refresh = useCallback(
    (unitDocuments: LinkedDocument[]) =>
      setState((prev) => ({ ...prev, items: withLatest(prev.items, unitDocuments) })),
    [],
  );

  const { items, saved } = state;
  return useMemo(() => {
    const documentIds = items.map((i) => i.id);
    return {
      documents: shownDocuments(items),
      documentIds,
      changed: idsChanged(documentIds, saved),
      reset,
      add,
      remove,
      refresh,
    };
  }, [items, saved, reset, add, remove, refresh]);
}
