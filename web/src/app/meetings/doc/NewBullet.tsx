import { useEffect, useEffectEvent, useState } from "react";

import { useMeeting } from "../MeetingContext";
import type { Party } from "../parties";
import type { Attachment } from "./attachments";
import { attachmentKey } from "./attachments";
import BulletBody from "./BulletBody";
import BulletRow from "./BulletRow";
import { GAP, NEW, useDoc } from "./DocContext";
import { PendingPill } from "./Pill";

/** What a new bullet is made from. `owner` is null for nobody. */
export interface Draft {
  text: string;
  owner: Party | null;
  attachments: readonly Attachment[];
}

/**
 * The empty bullet at the bottom, and one opened between two others with Enter. Enter or
 * leaving it adds what was typed; attaching something adds it at once.
 */
export default function NewBullet({
  place,
  defaultOwner,
  onAdd,
  onBack,
}: {
  place: typeof NEW | typeof GAP;
  /** Whose it is unless someone else, or nobody, is picked. */
  defaultOwner: Party | null;
  /** `goOn` to carry on writing in the bullet this makes. */
  onAdd: (draft: Draft, goOn: boolean) => void;
  /** Backspace with nothing typed. */
  onBack: () => void;
}) {
  const { session } = useMeeting();
  const { active, moving, uploadAll } = useDoc();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Party | null | undefined>(undefined);
  const owner = picked === undefined ? defaultOwner : picked;
  const isActive = active === place;

  const add = (attachments: readonly Attachment[], goOn: boolean) => {
    if (!text.trim() && attachments.length === 0) return;
    onAdd({ text: text.trim(), owner, attachments }, goOn);
    setText("");
    setPicked(undefined);
  };

  const onFiles = async (files: File[]) => {
    // Taken now, as more may be typed here by the time they have uploaded.
    const draft = { text: text.trim(), owner };
    setText("");
    setPicked(undefined);
    const attachments = await uploadAll(files);
    if (draft.text || attachments.length > 0)
      onAdd({ ...draft, attachments }, false);
  };

  const leave = useEffectEvent(() => add([], false));
  useEffect(() => {
    if (!isActive) return;
    return () => leave();
  }, [isActive]);

  // So that closing the tab with something typed asks first.
  useEffect(() => {
    if (!text.trim()) return;
    session.drafts.set(place, text);
    return () => void session.drafts.delete(place);
  }, [session, place, text]);

  const arriving = moving.filter((m) => m.to === place);
  return (
    <BulletRow place={place} onFiles={onFiles}>
      <BulletBody
        place={place}
        text={text}
        onText={setText}
        alwaysOpen
        untitled=""
        owner={owner}
        onOwner={async (p) => {
          setPicked(p);
          return true;
        }}
        attachments={[]}
        onAttach={(added) => add(added, true)}
        onFiles={onFiles}
        onEnter={() => add([], false)}
        onEmptyBackspace={onBack}
        pills={
          arriving.length > 0 &&
          arriving.map((m) => (
            <PendingPill key={attachmentKey(m.item)} item={m.item} />
          ))
        }
      />
    </BulletRow>
  );
}
