import type { PhotoDay } from './time';
import type { Photo } from './types';

export const GRID_GAP = 2;

// 3 columns on phones, more as the window widens (iPad, web).
export function columnsFor(width: number): number {
  if (width < 600) return 3;
  return Math.max(4, Math.floor(width / 160));
}

export type StreamItem =
  { type: 'heading'; key: string; title: string } | { type: 'row'; key: string; photos: Photo[] };

// Days as a flat list for a FlatList: each day's heading, then its photos in rows of `columns`.
export function buildItems(days: PhotoDay[], columns: number): StreamItem[] {
  const items: StreamItem[] = [];
  for (const day of days) {
    items.push({ type: 'heading', key: `h:${day.key}`, title: day.title });
    for (let i = 0; i < day.photos.length; i += columns) {
      const photos = day.photos.slice(i, i + columns);
      items.push({ type: 'row', key: `r:${photos[0].id}`, photos });
    }
  }
  return items;
}

// The side of a square cell so `columns` of them and their gaps fill `width`.
export function cellSize(width: number, columns: number): number {
  return Math.floor((width - GRID_GAP * (columns - 1)) / columns);
}
