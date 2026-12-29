// `ids` with `id` put just after `after`, or first when that is null. If `after` isn't listed
// (deleted meanwhile), it goes last.
export function placedAfter(ids: readonly string[], id: string, after: string | null): string[] {
  if (after === id) return [...ids];
  const next = ids.filter((i) => i !== id);
  const at = after === null ? 0 : next.indexOf(after) + 1;
  next.splice(after !== null && at === 0 ? next.length : at, 0, id);
  return next;
}

// The same, just before `before`.
export function placedBefore(ids: readonly string[], id: string, before: string): string[] {
  if (before === id) return [...ids];
  const next = ids.filter((i) => i !== id);
  const at = next.indexOf(before);
  next.splice(at < 0 ? next.length : at, 0, id);
  return next;
}

export const sameOrder = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);
