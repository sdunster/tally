/** Wording for the Documents pages. */
import { toPlainText } from "@tally/core/markdown";
import { DAY_SECONDS, nowSeconds } from "../meetings/time";

/** The first line of the text that says something, without its Markdown. */
export function snippet(content: string): string | null {
  return (
    toPlainText(content)
      .split("\n")
      .find((line) => line.trim())
      ?.trim() ?? null
  );
}

/** Whether a title has the search in it: the same rule as the app and the API. */
export function titleMatches(title: string, search: string): boolean {
  return title.toLowerCase().includes(search.trim().toLowerCase());
}

/** "Deleted 2 days ago, 28 days left": how long it can still be restored. */
export function deletedLine(
  deletedAt: number | null | undefined,
  purgeAt: number | null | undefined,
  now: number = nowSeconds(),
): string {
  const ago = Math.floor((now - (deletedAt ?? now)) / DAY_SECONDS);
  const left = Math.max(0, Math.ceil(((purgeAt ?? now) - now) / DAY_SECONDS));
  const when =
    ago <= 0
      ? "Deleted today"
      : ago === 1
        ? "Deleted yesterday"
        : `Deleted ${ago} days ago`;
  return `${when}, ${left === 1 ? "1 day" : `${left} days`} left`;
}
