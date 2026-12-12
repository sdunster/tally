import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "../../lib/tw";

/** The ⋯ button floating over a meeting, and the menu it opens. */
export default function HeaderMenu({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) close(menu.current);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  return (
    <details
      ref={menu}
      className="relative"
      // For the keyboard. Only when the focus goes somewhere else: Safari doesn't focus
      // what is clicked, so there a click in the menu takes the focus nowhere, and
      // closing for that would hide what is being clicked before the click lands.
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (to && !e.currentTarget.contains(to)) close(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") close(e.currentTarget);
      }}
    >
      <summary
        aria-label="More"
        className={cn(
          className,
          "list-none [&::-webkit-details-marker]:hidden",
        )}
      >
        ⋯
      </summary>
      <div className="absolute top-full right-0 z-20 mt-2 flex w-60 flex-col gap-1 rounded-xl border border-line bg-surface p-2 text-ink shadow-xl">
        {children}
      </div>
    </details>
  );
}

function close(menu: Element | null | undefined) {
  menu?.removeAttribute("open");
}

/** Something to do from the menu, which closes it. */
export function MenuItem({
  onClick,
  shortcut,
  disabled,
  className,
  children,
}: {
  onClick: () => void;
  /** The key that does the same, shown beside it. */
  shortcut?: string;
  disabled?: boolean;
  className?: string;
  children: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-keyshortcuts={shortcut}
      onClick={(e) => {
        close(e.currentTarget.closest("details"));
        onClick();
      }}
      className={cn(
        "flex cursor-pointer items-center rounded-lg px-2 py-2 text-left hover:bg-surface-raised disabled:cursor-default disabled:opacity-50",
        className,
      )}
    >
      {children}
      {shortcut && (
        <kbd
          aria-hidden
          className="ml-auto font-[inherit] text-sm text-ink-muted"
        >
          {shortcut}
        </kbd>
      )}
    </button>
  );
}
