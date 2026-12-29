import { createContext, useContext } from "react";

import type { LinkField } from "@tally/core/meetings";
import type { MeetingSession } from "./session";
import { escapeMarkdown } from "@tally/core/markdown";

export interface MeetingTools {
  session: MeetingSession;
  /** The topic being written in, which things are added to, if one is. */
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
  if (!tools) throw new Error("useMeeting must be used within a meeting");
  return tools;
}

/** Puts something on the agenda: linked from the topic being written in, or as its own. */
export function useAdd() {
  const { session, topicId, showTopic, run } = useMeeting();
  return (field: LinkField, id: string, name: string) =>
    run(async () => {
      if (topicId) {
        await session.link(topicId, field, [id]);
      } else {
        showTopic(
          await session.addTopic(escapeMarkdown(name), { [field]: [id] }),
        );
      }
    });
}
