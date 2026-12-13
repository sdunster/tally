import { useEffect, useRef, useState, type RefObject } from 'react';
import { useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

import { gapAt } from './rows';

// How near the top or bottom of the screen a dragged row scrolls the agenda, and how fast.
const EDGE = 150;
const STEP = 9;
// Held and let go without going further than this, it wasn't a drag.
const STILL = 8;

type Scroller = { scrollTo: (to: { y: number; animated: boolean }) => void };

export type RowDrag = {
  // The row being dragged and the gap between rows it would go in; null when none is.
  dragging: { key: string; gap: number } | null;
  // Where the line showing that gap goes, in the list.
  lineY: number | null;
  // How far the dragged row is from its place.
  offset: SharedValue<number>;
  // How far the list has scrolled under it since it was picked up.
  scrolled: SharedValue<number>;
  onRowLayout: (key: string, e: LayoutChangeEvent) => void;
  onScroll: (y: number) => void;
  // The heights of the scroll view and of what is in it, so dragging stops at its end.
  onHeights: (heights: { view?: number; content?: number }) => void;
  begin: (key: string) => void;
  update: (translation: number, screenY: number) => void;
  end: () => void;
  yOf: (key: string) => number | null;
};

// Holding a row and dragging it to another place in a list inside a scroll view. `keys` are
// the rows in order; `onDrop` gets the gap it was let go in, and `onHold` a row that was held
// but not dragged.
export function useRowDrag({
  keys,
  scroller,
  onDrop,
  onHold,
}: {
  keys: string[];
  scroller: RefObject<Scroller | null>;
  onDrop: (key: string, gap: number) => void;
  onHold: (key: string) => void;
}): RowDrag {
  const { height: screen } = useWindowDimensions();
  const layouts = useRef(new Map<string, { y: number; height: number }>());
  const scrollY = useRef(0);
  const heights = useRef({ view: 0, content: 0 });
  const state = useRef({ key: null as string | null, startScroll: 0, translation: 0, screenY: 0, furthest: 0 });
  const offset = useSharedValue(0);
  const scrolled = useSharedValue(0);
  const [drag, setDrag] = useState<{ key: string; gap: number; lineY: number } | null>(null);

  const place = () => {
    const { key, translation, startScroll } = state.current;
    const own = key === null ? undefined : layouts.current.get(key);
    if (key === null || !own) return;
    const boxes = keys.flatMap((k) => layouts.current.get(k) ?? []);
    const gap = gapAt(boxes, own.y + own.height / 2 + translation + scrollY.current - startScroll);
    const last = boxes[boxes.length - 1];
    const lineY = gap < boxes.length ? boxes[gap].y : last ? last.y + last.height : 0;
    setDrag((prev) => (prev?.key === key && prev.gap === gap && prev.lineY === lineY ? prev : { key, gap, lineY }));
  };

  // Near an edge, the list keeps scrolling for as long as the row is held there.
  const key = drag?.key ?? null;
  useEffect(() => {
    if (key === null) return;
    const timer = setInterval(() => {
      const { screenY, furthest } = state.current;
      if (furthest <= STILL) return;
      const by = screenY < EDGE ? -STEP : screenY > screen - EDGE ? STEP : 0;
      const { view, content } = heights.current;
      const to = Math.min(Math.max(0, scrollY.current + by), Math.max(0, content - view));
      // Never back the other way, from a list already past its end.
      if (by !== 0 && Math.sign(to - scrollY.current) === Math.sign(by)) {
        scroller.current?.scrollTo({ y: to, animated: false });
      }
    }, 16);
    return () => clearInterval(timer);
  }, [key, screen, scroller]);

  return {
    dragging: drag,
    lineY: drag?.lineY ?? null,
    offset,
    scrolled,
    onRowLayout: (row, e) => {
      const { y, height } = e.nativeEvent.layout;
      layouts.current.set(row, { y, height });
    },
    onScroll: (y) => {
      scrollY.current = y;
      if (state.current.key === null) return;
      scrolled.set(y - state.current.startScroll);
      place();
    },
    onHeights: (change) => {
      heights.current = { ...heights.current, ...change };
    },
    begin: (row) => {
      state.current = { key: row, startScroll: scrollY.current, translation: 0, screenY: screen / 2, furthest: 0 };
      scrolled.set(0);
      offset.set(0);
      place();
    },
    update: (translation, screenY) => {
      const now = state.current;
      state.current = {
        ...now,
        translation,
        screenY,
        furthest: Math.max(now.furthest, Math.abs(translation)),
      };
      place();
    },
    end: () => {
      const { key: row, furthest } = state.current;
      state.current = { ...state.current, key: null };
      setDrag(null);
      if (row === null) return;
      if (furthest <= STILL) onHold(row);
      else if (drag) onDrop(row, drag.gap);
    },
    yOf: (row) => layouts.current.get(row)?.y ?? null,
  };
}
