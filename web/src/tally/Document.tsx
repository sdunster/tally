import { useEffect, type ReactNode } from "react";

import { Panel, PanelBox, PanelTitle } from "../components/ui/Panel";

export const SUPPORT_EMAIL = "support@tally.sdunster.com";

/** A page of reading, such as the privacy policy: a wide panel with a title. */
export function Document({
  title,
  updated,
  children,
}: {
  title: string;
  /** When the text last changed, as shown, e.g. "11 November 2026". */
  updated?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · Tally`;
  }, [title]);

  return (
    <Panel>
      <PanelBox wide>
        <PanelTitle>{title}</PanelTitle>
        {updated && (
          <p className="mt-3 mb-0 text-ink-muted">Last updated {updated}</p>
        )}
        <div className="mt-6 text-lg/normal text-ink-panel">{children}</div>
        <nav className="mt-10 flex gap-6 border-t border-black/10 pt-4 text-ink-muted dark:border-white/10">
          <a
            className="text-navy underline dark:text-accent-light"
            href="/support"
          >
            Support
          </a>
          <a
            className="text-navy underline dark:text-accent-light"
            href="/privacy"
          >
            Privacy policy
          </a>
        </nav>
      </PanelBox>
    </Panel>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-8 mb-2 font-title text-2xl/tight text-navy dark:text-accent-light">
      {children}
    </h2>
  );
}

export function Para({ children }: { children: ReactNode }) {
  return <p className="my-3">{children}</p>;
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="my-3 list-disc space-y-2 pl-6">{children}</ul>;
}

export function Email() {
  return (
    <a
      className="text-navy underline dark:text-accent-light"
      href={`mailto:${SUPPORT_EMAIL}`}
    >
      {SUPPORT_EMAIL}
    </a>
  );
}
