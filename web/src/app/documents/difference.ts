/** The one stretch of `from` to replace to make it `to`. */
export function difference(from: string, to: string) {
  const most = Math.min(from.length, to.length);
  let start = 0;
  while (start < most && from[start] === to[start]) start++;
  let same = 0;
  while (
    same < most - start &&
    from[from.length - 1 - same] === to[to.length - 1 - same]
  )
    same++;
  return {
    start,
    end: from.length - same,
    insert: to.slice(start, to.length - same),
  };
}
