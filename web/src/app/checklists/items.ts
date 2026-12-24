/**
 * The rules for a checklist's items while it is being edited, as in the app
 * (`app/src/checklists/items.ts`). The limits are the API's.
 */

export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 2000;
export const MAX_ITEMS = 100;
export const MAX_ITEM = 200;

/** An item in the editor. `key` keeps its row the same while items move around it. */
export interface DraftItem {
  readonly key: string;
  readonly text: string;
}

let nextKey = 1;

export function draftItems(texts: readonly string[]): DraftItem[] {
  return texts.map((text) => ({ key: `item-${nextKey++}`, text }));
}

/**
 * What typing or pasting into the "add item" field adds: one item per line, without
 * blank lines or a leading bullet, number or tick box ("- ", "3. ", "[ ] ").
 */
export function splitItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)?(?:\[[ xX]?\]\s*)?/, "")
        .trim()
        .slice(0, MAX_ITEM)
        .trim(),
    )
    .filter((line) => line.length > 0);
}

/** Adds what was typed to the end, up to the most a checklist can have. */
export function addItems(
  items: readonly DraftItem[],
  text: string,
): DraftItem[] {
  const room = Math.max(0, MAX_ITEMS - items.length);
  return [...items, ...draftItems(splitItems(text).slice(0, room))];
}

/** Moves the item at `index` one place up (-1) or down (1), if there is one. */
export function moveItem(
  items: readonly DraftItem[],
  index: number,
  by: -1 | 1,
): readonly DraftItem[] {
  const to = index + by;
  if (!items[index] || !items[to]) return items;
  return items.with(index, items[to]).with(to, items[index]);
}

/** The items to save: trimmed, with any left blank dropped. */
export function itemTexts(items: readonly DraftItem[]): string[] {
  return items.map((i) => i.text.trim()).filter((t) => t.length > 0);
}

/** "1 item", "12 items". */
export function itemCount(count: number): string {
  return count === 1 ? "1 item" : `${count} items`;
}
