import type { Kind } from "./attachments";

const PATHS: Record<Kind, string> = {
  task: "M3 2.5h10a.5.5 0 0 1 .5.5v10a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5ZM5.2 8.2l2 2 3.8-4.2",
  event: "M2.5 4h11v9.5h-11ZM2.5 7h11M5.5 2v3M10.5 2v3",
  reservation:
    "M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2ZM8 4.8V8l2.3 1.6",
  oncall:
    "M4 2.5h2l1 3-1.4 1.1a8 8 0 0 0 3.8 3.8L10.5 9l3 1v2c0 .8-.7 1.5-1.5 1.5C6.8 13.5 2.5 9.2 2.5 4c0-.8.7-1.5 1.5-1.5Z",
  equipment:
    "M1.5 4h8v7h-8ZM9.5 6.5h3l2 2V11h-5ZM3.2 11a1.3 1.3 0 1 0 2.6 0M10.7 11a1.3 1.3 0 1 0 2.6 0",
  document: "M4 2h5l3.5 3.5V14H4ZM9 2v3.5h3.5M6 8.5h4.5M6 11h4.5",
  photo: "M2 3.5h12v9H2ZM2 11l3.5-3.5 2.5 2.5 2-2L14 11.5M10.5 6h.01",
};

/** A small outline for a kind of attachment, beside words that name it. */
export default function KindIcon({ kind }: { kind: Kind }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className="size-[1em] shrink-0 fill-none stroke-current stroke-[1.3] [stroke-linecap:round] [stroke-linejoin:round]"
    >
      <path d={PATHS[kind]} />
    </svg>
  );
}
