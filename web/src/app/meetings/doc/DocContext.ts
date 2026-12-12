import { createContext, useContext } from "react";

import type { Party } from "../parties";
import type { Attachment } from "./attachments";

/** Where the writing is: a bullet's ID, the new one at the bottom, or one in between. */
export type Place = string;
export const NEW = "new";
export const GAP = "gap";

export type Drag =
  | { type: "bullet"; id: string }
  | {
      type: "pill";
      item: Attachment;
      from: string;
      /** Everything on the bullet it is dragged from, itself included. */
      all: readonly Attachment[];
    };

/** What a drop would do: land on a bullet, or put a bullet before or after it. */
export interface DropTarget {
  place: Place;
  edge: "on" | "before" | "after";
}

/** A pill on its way to another bullet, shown there already. */
export interface Moving {
  item: Attachment;
  from: string;
  to: Place;
}

export interface DocTools {
  active: Place | null;
  activate: (place: Place | null) => void;
  /** Move the writing to the bullet above (-1) or below (1). */
  step: (from: Place, by: 1 | -1) => void;
  /** Start a new bullet under this one. */
  insertAfter: (id: string) => void;
  /** Move a bullet up (-1) or down (1). */
  shift: (id: string, by: 1 | -1) => void;
  /** Delete a bullet, going on in the one above. */
  remove: (id: string, stepBack?: boolean) => void;

  people: readonly Party[];

  /** `all` is what is on the bullet now, which its name may have been made from. */
  attach: (
    id: string,
    all: readonly Attachment[],
    added: readonly Attachment[],
  ) => Promise<boolean>;
  detach: (
    id: string,
    all: readonly Attachment[],
    item: Attachment,
  ) => Promise<boolean>;
  /** Upload files, saying so. Those that fail are left out. */
  uploadAll: (files: readonly File[]) => Promise<Attachment[]>;

  drag: Drag | null;
  setDrag: (drag: Drag | null) => void;
  over: DropTarget | null;
  setOver: (over: DropTarget | null) => void;
  /** Finish the drag here; `all` as for `attach`. */
  drop: (target: DropTarget, all: readonly Attachment[]) => void;
  moving: readonly Moving[];
}

export const DocContext = createContext<DocTools | null>(null);

export function useDoc(): DocTools {
  const tools = useContext(DocContext);
  if (!tools) throw new Error("useDoc must be used within MeetingDoc");
  return tools;
}
