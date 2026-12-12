import { useEffect, useRef } from "react";

/** In a popover, so it shows over an open dialog, which is where changes are made. */
export default function Message({ text }: { text: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    // Shown again each time, to come above a dialog opened since.
    if (el.matches(":popover-open")) el.hidePopover();
    if (text) el.showPopover();
  }, [text]);
  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className="inset-x-0 top-auto bottom-6 mx-auto w-fit max-w-[80vw] rounded-full border-0 bg-neutral-900 px-6 py-2.5 text-lg text-white shadow-xl dark:bg-neutral-100 dark:text-neutral-900"
    >
      {text}
    </div>
  );
}
