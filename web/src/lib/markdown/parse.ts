import { isSafeUrl, parseInline, parseLines } from "./inline";
import type { Block, ListItem } from "./types";

// Note content is a small subset of Markdown, parsed line by line into blocks and then
// inline nodes:
//   - paragraphs (a single newline is a line break, leading spaces are kept), `# ` and `## `
//     headings, `- ` / `* ` / `1. ` lists with one nesting level, `>` quotes, ``` fences
//     and lines that are exactly an image, `![alt](target)`;
//   - **bold**, *italic*, ~~strike~~, `code`, [links](https://…), bare URLs, emails and
//     Australian phone numbers, and backslash escapes. Underscores are never emphasis.
// Everything else, and any syntax that doesn't complete, is kept as the literal text typed.
// Nothing is ever dropped or reported as an error.

const FENCE = "```";
const CLOSING_FENCE = /^```[ \t]*$/;
const IMAGE = /^!\[([^\]]*)\]\((\S+)\)\s*$/;
const HEADING = /^(#{1,2}) +(\S.*?)\s*$/;
const BULLET = /^([ \t]*)[-*] (.*)$/;
const NUMBERED = /^([ \t]*)(\d{1,9})\. (.*)$/;

export type ImageTarget =
  | { kind: "attachment"; id: string }
  // Remote images are never loaded: they're shown as the link they point at.
  | { kind: "link"; url: string }
  // Not a target we open, so the line is shown as typed.
  | { kind: "text" };

export function classifyImage(target: string): ImageTarget {
  const attachment = /^attachment:(\S+)$/.exec(target);
  if (attachment) return { kind: "attachment", id: attachment[1] };
  return isSafeUrl(target) ? { kind: "link", url: target } : { kind: "text" };
}

function listItem(line: string): ListItem | null {
  const bullet = BULLET.exec(line);
  const numbered = bullet ? null : NUMBERED.exec(line);
  const m = bullet ?? numbered;
  if (!m) return null;
  const indent = m[1];
  return {
    depth: indent.includes("\t") || indent.length >= 2 ? 1 : 0,
    number: numbered ? numbered[2] : null,
    children: parseInline(numbered ? numbered[3] : m[2]),
    raw: line,
  };
}

export function parseMarkdown(content: string): Block[] {
  const lines = content.split(/\r\n|\r|\n/);
  const blocks: Block[] = [];
  // Whether a fence can still be closed: false once past the last closing line.
  let lastClosing = -1;
  lines.forEach((line, i) => {
    if (CLOSING_FENCE.test(line)) lastClosing = i;
  });
  const opensFence = (i: number) =>
    lines[i].startsWith(FENCE) && lastClosing > i;
  const startsBlock = (i: number) => {
    const line = lines[i];
    return (
      opensFence(i) ||
      line.startsWith(">") ||
      HEADING.test(line) ||
      IMAGE.test(line) ||
      BULLET.test(line) ||
      NUMBERED.test(line)
    );
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (opensFence(i)) {
      let end = i + 1;
      while (!CLOSING_FENCE.test(lines[end])) end++;
      blocks.push({
        type: "code",
        text: lines.slice(i + 1, end).join("\n"),
        raw: lines.slice(i, end + 1).join("\n"),
      });
      i = end + 1;
      continue;
    }

    const image = IMAGE.exec(line);
    if (image) {
      blocks.push({
        type: "image",
        alt: image[1],
        target: image[2],
        raw: line,
      });
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length === 1 ? 1 : 2,
        children: parseInline(heading[2]),
        raw: line,
      });
      i++;
      continue;
    }

    if (line.startsWith(">")) {
      const start = i;
      // One `>` and one optional space come off; there's no lazy continuation.
      while (i < lines.length && lines[i].startsWith(">")) i++;
      const quoted = lines.slice(start, i);
      blocks.push({
        type: "quote",
        children: parseLines(quoted.map((l) => l.replace(/^> ?/, ""))),
        raw: quoted.join("\n"),
      });
      continue;
    }

    if (listItem(line)) {
      const start = i;
      const items: ListItem[] = [];
      for (
        let item = listItem(lines[i]);
        item;
        item = i < lines.length ? listItem(lines[i]) : null
      ) {
        items.push(item);
        i++;
      }
      blocks.push({
        type: "list",
        items,
        raw: lines.slice(start, i).join("\n"),
      });
      continue;
    }

    // A paragraph runs until a blank line or the start of another block. The first line
    // is always part of it, which is how an unclosed fence stays literal.
    const start = i;
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(i)) i++;
    const para = lines.slice(start, i);
    blocks.push({
      type: "paragraph",
      children: parseLines(para),
      raw: para.join("\n"),
    });
  }
  return blocks;
}
