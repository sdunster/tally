import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";

import { cn } from "../../lib/tw";
import LoadingIndicator from "../LoadingIndicator";
import RelayErrorBoundary from "../RelayErrorBoundary";

/**
 * A modal dialog, open for as long as it is mounted. It closes by its button or
 * Escape, never by a click outside, which would lose a half-filled form. What is in it
 * may load with `useRetryableLazyLoadQuery`.
 */
export default function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useModal();
  return (
    <dialog
      ref={ref}
      aria-label={title}
      {...closing(onClose)}
      className="m-auto max-h-[85dvh] w-[min(36rem,calc(100vw-2rem))] animate-dialog-in flex-col overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:animate-fade-in backdrop:bg-black/50 open:flex motion-reduce:animate-none"
    >
      <Header title={title} onClose={onClose} className="px-5 py-3 text-xl" />
      <Body className="min-h-0 overflow-y-auto p-5">{children}</Body>
    </dialog>
  );
}

/**
 * Escape closes it through `onClose`, so that it is open while it is mounted. React also
 * tells a dialog of the closing of one opened from inside it, which isn't its own.
 */
const closing = (onClose: () => void): ComponentProps<"dialog"> => ({
  onCancel: (e) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    onClose();
  },
  onClose: (e) => {
    if (e.target !== e.currentTarget) return;
    // The browser may close it regardless of onCancel.
    if (!e.currentTarget.open) onClose();
  },
});

function Header({
  title,
  onClose,
  className,
}: {
  title: string;
  onClose: () => void;
  className: string;
}) {
  return (
    <header
      className={cn(
        "flex items-center gap-4 border-b border-line-faint",
        className,
      )}
    >
      <h2 className="m-0 min-w-0 truncate text-[1em] font-semibold">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="-mr-2 ml-auto size-9 shrink-0 cursor-pointer rounded-full text-2xl/none text-ink-muted hover:bg-surface-raised"
      >
        ×
      </button>
    </header>
  );
}

/** What is in a dialog, with somewhere to show that it is loading or couldn't. */
function Body({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      data-body
      tabIndex={-1}
      className={cn("focus:outline-none", className)}
    >
      <RelayErrorBoundary canRetry>
        <Suspense fallback={<LoadingIndicator />}>
          <Contents>{children}</Contents>
        </Suspense>
      </RelayErrorBoundary>
    </div>
  );
}

/** Focus the first field, or with none what scrolls, so the keyboard works there. */
function focusContents(dialog: HTMLDialogElement) {
  const first =
    dialog.querySelector<HTMLElement>("input, textarea, select") ??
    dialog.querySelector<HTMLElement>("[data-body]");
  first?.focus();
}

/** What is in a dialog, which takes the focus again each time it has loaded. */
function Contents({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Being hidden while loading drops the focus. React runs this again on showing it.
  useLayoutEffect(() => {
    const dialog = ref.current?.closest("dialog");
    if (dialog?.open) focusContents(dialog);
  }, []);
  return (
    <>
      <span ref={ref} hidden />
      {children}
    </>
  );
}

/** A ref for a `<dialog>` that is modal while mounted. */
function useModal() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      // The browser picks the first button, which is Close, and `autoFocus` ran too
      // soon to count: the dialog wasn't showing yet.
      focusContents(dialog);
    }
    return () => dialog?.close();
  }, []);
  return ref;
}

/** The anchor of the popover this is in, which one opened from it takes the place of. */
const Anchor = createContext<string | null>(null);

/**
 * A dialog the size of what is in it, beside what it was opened from, which leaves the rest
 * of the page as it was to look at. `anchor` is the `anchor-name` of what it goes beside;
 * one opened from another goes where that is, hiding it meanwhile. A click outside closes
 * it, unless it `keeps` what has been filled in.
 */
export function Popover({
  title,
  anchor,
  keeps = false,
  onClose,
  children,
}: {
  title: string;
  anchor?: string;
  keeps?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useModal();
  const outer = useContext(Anchor);
  const name = anchor ?? outer;
  // Whether the press began outside: one that only ended there was selecting text.
  const pressed = useRef(false);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      {...closing(onClose)}
      // What is in it covers all of it, so the dialog itself is only hit by its backdrop.
      onPointerDown={(e) => {
        pressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (!keeps && pressed.current && e.target === e.currentTarget)
          onClose();
      }}
      style={{ positionAnchor: name ?? undefined }}
      className="popover-anchored visible w-[min(28rem,calc(100vw-2rem))] animate-dialog-in flex-col overflow-hidden rounded-2xl bg-surface p-0 text-ink backdrop:bg-transparent open:flex has-[dialog[open]]:invisible motion-reduce:animate-none"
    >
      <Header title={title} onClose={onClose} className="px-4 py-2 text-lg" />
      <Body className="min-h-0 overflow-y-auto p-4">
        <Anchor value={name}>{children}</Anchor>
      </Body>
    </dialog>
  );
}

/** A dialog over the whole screen, for looking at one thing. */
export function FullScreenDialog({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useModal();
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col border-0 bg-neutral-950 p-0 text-white open:flex"
    >
      <header className="flex items-center gap-3 px-5 py-2">
        <span className="min-w-0 truncate text-lg">{label}</span>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto shrink-0 cursor-pointer rounded-full border border-white/50 px-4 py-1 hover:bg-white/15"
        >
          Close
        </button>
      </header>
      <div
        data-body
        tabIndex={-1}
        className="min-h-0 flex-1 focus:outline-none"
      >
        <RelayErrorBoundary canRetry>
          <Suspense fallback={<LoadingIndicator />}>
            <Contents>{children}</Contents>
          </Suspense>
        </RelayErrorBoundary>
      </div>
    </dialog>
  );
}
