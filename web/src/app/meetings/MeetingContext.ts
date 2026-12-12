import { createContext, useContext } from "react";

import type { LinkField } from "./links";
import type { MeetingSession } from "./session";
import { escapeMarkdown } from "./textState";

export interface MeetingTools {
  session: MeetingSession;
  /** The topic on show, which things are added to; null with an empty agenda. */
  topicId: string | null;
  showTopic: (id: string) => void;
  /** Show the unit's photo stream over the whole screen. */
  openPhotos: () => void;
  /** Say something briefly at the bottom of the screen. */
  say: (message: string) => void;
  /** Run a change, saying so if it fails. Resolves to whether it worked. */
  run: (change: () => Promise<unknown>) => Promise<boolean>;
}

export const MeetingContext = createContext<MeetingTools | null>(null);

export function useMeeting(): MeetingTools {
  const tools = useContext(MeetingContext);
  if (!tools) throw new Error("useMeeting must be used within MeetingScreen");
  return tools;
}

/** Puts something on the agenda: linked from the topic on show, or as its own topic. */
export type Add = (
  field: LinkField,
  id: string,
  name: string,
) => Promise<boolean>;

export function useAdd(asNewTopic = false): Add {
  const { session, topicId, showTopic, run } = useMeeting();
  return (field, id, name) =>
    run(async () => {
      if (topicId && !asNewTopic) {
        await session.link(topicId, field, [id]);
      } else {
        showTopic(
          await session.addTopic(escapeMarkdown(name), { [field]: [id] }),
        );
      }
    });
}
