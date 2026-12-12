/** `ids` with the one at `from` moved to `to`; the same list if that changes nothing. */
export function moved(ids: string[], from: number, to: number): string[] {
  if (from === to || !(from in ids) || !(to in ids)) return ids;
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** `ids` with `id` put just before (`side` 0) or after (1) `beside`. */
export function placed(
  ids: readonly string[],
  id: string,
  beside: string,
  side: 0 | 1,
): string[] {
  if (id === beside) return [...ids];
  const next = ids.filter((i) => i !== id);
  const at = next.indexOf(beside);
  next.splice(at < 0 ? next.length : at + side, 0, id);
  return next;
}
