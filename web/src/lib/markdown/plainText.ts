import { inlineText } from "./inline";
import { classifyImage, parseMarkdown } from "./parse";
import type { Block } from "./types";

function blockText(block: Block): string {
  switch (block.type) {
    case "paragraph":
    case "quote":
    case "heading":
      return inlineText(block.children);
    case "list":
      return block.items.map((item) => inlineText(item.children)).join("\n");
    case "code":
      return block.text;
    case "image":
      return classifyImage(block.target).kind === "text"
        ? block.raw
        : block.alt || "[Photo]";
  }
}

// A note's text without its markup: the markers are gone, link text is kept, an image is
// its caption (or "[Photo]") and the lines of a fence are skipped. Blocks are separated by
// a blank line.
export function toPlainText(content: string): string {
  return parseMarkdown(content)
    .map(blockText)
    .filter((t) => t.length > 0)
    .join("\n\n");
}
