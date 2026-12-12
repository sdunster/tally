import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";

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
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        // The browser may close it regardless of onCancel.
        if (!e.currentTarget.open) onClose();
      }}
      className="m-auto max-h-[85dvh] w-[min(36rem,calc(100vw-2rem))] animate-dialog-in flex-col overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:animate-fade-in backdrop:bg-black/50 open:flex motion-reduce:animate-none"
    >
      <header className="flex items-center gap-4 border-b border-line-faint px-5 py-3">
        <h2 className="m-0 text-xl font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-2 ml-auto size-9 cursor-pointer rounded-full text-2xl/none text-ink-muted hover:bg-surface-raised"
        >
          ×
        </button>
      </header>
      <div
        data-body
        tabIndex={-1}
        className="min-h-0 overflow-y-auto p-5 focus:outline-none"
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
