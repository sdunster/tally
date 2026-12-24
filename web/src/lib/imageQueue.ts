/**
 * How many of the unit's images to ask for at once. Each one the CDN doesn't have runs a
 * Lambda, and AWS refuses those over the account's limit, which prod and preprod share.
 */
const AT_ONCE = 4;

interface Turn {
  readonly start: () => void;
}

let waiting: readonly Turn[] = [];
const loading = new Set<Turn>();

function next() {
  while (loading.size < AT_ONCE && waiting.length > 0) {
    const [turn, ...rest] = waiting;
    waiting = rest;
    loading.add(turn);
    turn.start();
  }
}

/** Calls `start` when there is room. Call what it returns once done, or to give up. */
export function takeTurn(start: () => void): () => void {
  const turn: Turn = { start };
  waiting = [...waiting, turn];
  next();
  return () => {
    waiting = waiting.filter((t) => t !== turn);
    if (loading.delete(turn)) next();
  };
}
