import KindIcon from "../meetings/doc/KindIcon";

/** A note's outline, or a PDF's, which says that it is one. */
export default function DocumentIcon({ kind }: { kind: string }) {
  return (
    <span
      className={`flex w-9 shrink-0 flex-col items-center text-2xl ${kind === "PDF" ? "text-red-700 dark:text-red-400" : "text-navy"}`}
    >
      <KindIcon kind="document" />
      <span className="text-[0.65rem]/tight font-bold">
        {kind === "PDF" ? "PDF" : <span className="sr-only">Note</span>}
      </span>
    </span>
  );
}
