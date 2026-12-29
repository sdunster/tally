/** `ids` with the one at `from` moved to `to`; the same list if that changes nothing. */
export function moved(ids: string[], from: number, to: number): string[] {
  if (from === to || !(from in ids) || !(to in ids)) return ids;
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
