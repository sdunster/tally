import type { InlineNode } from "./types";

// Backslash escapes: `\` before one of these gives the character itself.
const ESCAPABLE = "*_`~[]#>-\\";

// The only URLs an explicit link may point at.
const SAFE_URL = /^(?:https?:\/\/[A-Za-z0-9]\S*|mailto:\S+|tel:\S+)$/i;
export const isSafeUrl = (url: string) => SAFE_URL.test(url);

// How deep spans may nest.
const MAX_DEPTH = 32;

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

function runLength(s: string, i: number, ch: string): number {
  let n = 0;
  while (s[i + n] === ch) n++;
  return n;
}

type Code = { text: string; end: number };

// `code` starting at i: a run of backticks, closed by a run of the same length.
function matchCode(s: string, i: number): Code | null {
  const n = runLength(s, i, "`");
  let j = i + n;
  while (j < s.length) {
    const k = s.indexOf("`", j);
    if (k < 0) return null;
    const m = runLength(s, k, "`");
    if (m === n) return { text: s.slice(i + n, k), end: k + n };
    j = k + m;
  }
  return null;
}

type Link = { text: string; url: string; end: number };

// [text](url) starting at i, only when the url is one we open.
function matchLink(s: string, i: number): Link | null {
  let depth = 1;
  let j = i + 1;
  for (; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") j++;
    else if (c === "`") {
      const code = matchCode(s, j);
      j = code ? code.end - 1 : j + runLength(s, j, "`") - 1;
    } else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) break;
  }
  if (j >= s.length || s[j + 1] !== "(") return null;
  const text = s.slice(i + 1, j);
  if (!text.trim()) return null;
  let k = j + 2;
  let parens = 0;
  for (; k < s.length; k++) {
    const c = s[k];
    if (/[\s<>]/.test(c)) return null;
    if (c === "(") parens++;
    else if (c === ")" && parens-- === 0) break;
  }
  if (k >= s.length) return null;
  const url = s.slice(j + 2, k);
  return isSafeUrl(url) ? { text, url, end: k + 1 } : null;
}

type Auto = { text: string; url: string; end: number };

const URL_RE = /https?:\/\/[A-Za-z0-9][^\s<>]*/iy;
const EMAIL_RE =
  /[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![A-Za-z0-9_-])/y;
// Australian numbers. A match must not run into more digits or letters, or be followed
// by a space and another digit, so longer numbers and dates are left alone. Numbers
// starting 13 need their spaces: six bare digits is as likely to be a job number.
const PHONE_RE = new RegExp(
  "(?:" +
    [
      "04\\d\\d ?\\d{3} ?\\d{3}",
      "\\(0[2378]\\) ?\\d{4} ?\\d{4}",
      "0[2378] ?\\d{4} ?\\d{4}",
      "13 \\d\\d \\d\\d",
      "1[38]00 ?\\d{3} ?\\d{3}",
      "\\+61 ?[2-478](?: ?\\d){8}",
    ].join("|") +
    ")(?![A-Za-z0-9_])(?! \\d)",
  "y",
);

function sticky(re: RegExp, s: string, i: number): string | null {
  re.lastIndex = i;
  return re.exec(s)?.[0] ?? null;
}

function count(s: string, ch: string): number {
  return s.split(ch).length - 1;
}

// A bare http(s) URL at i, without the punctuation that usually ends a sentence or
// closes a bracket or emphasis around it.
function matchUrl(s: string, i: number): Auto | null {
  if (!/[Hh]/.test(s[i]) || /[A-Za-z0-9]/.test(s[i - 1] ?? "")) return null;
  let url = sticky(URL_RE, s, i);
  if (!url) return null;
  for (;;) {
    const last = url[url.length - 1];
    const pair =
      last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : null;
    if (
      /[.,;:!?'"*~]/.test(last) ||
      (pair && count(url, last) > count(url, pair))
    )
      url = url.slice(0, -1);
    else break;
  }
  return /^https?:\/\/[A-Za-z0-9]/i.test(url)
    ? { text: url, url, end: i + url.length }
    : null;
}

function matchAutolink(s: string, i: number): Auto | null {
  const c = s[i];
  const prev = s[i - 1] ?? "";
  const url = matchUrl(s, i);
  if (url) return url;
  if (/[A-Za-z0-9_%+-]/.test(c) && !/[A-Za-z0-9_%+.-]/.test(prev)) {
    const email = sticky(EMAIL_RE, s, i);
    if (email)
      return { text: email, url: `mailto:${email}`, end: i + email.length };
  }
  if (/[0-9(+1]/.test(c) && !/[A-Za-z0-9_+./-]/.test(prev)) {
    const phone = sticky(PHONE_RE, s, i);
    if (phone)
      return {
        text: phone,
        url: `tel:${phone.replace(/[^\d+]/g, "")}`,
        end: i + phone.length,
      };
  }
  return null;
}

// Parses one line of text. Anything that isn't a complete, valid construct stays literal.
// `noLinks` is for text inside a link, where there are no links or autolinks.
export function parseInline(s: string, noLinks = false): InlineNode[] {
  const out: InlineNode[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ type: "text", text });
    text = "";
  };

  // Where a span's closing delimiter starts, by position of its opener (-1 for none).
  const spans = new Map<string, number>();
  const links = new Map<number, Link | null>();
  const linkAt = (i: number) => {
    if (!links.has(i)) links.set(i, matchLink(s, i));
    return links.get(i)!;
  };

  // The closing delimiter of a `**`, `*` or `~~` span whose content starts at `from`. It
  // steps over code, links, bare URLs and any complete span inside, so those can't end
  // this one.
  const closer = (delim: string, from: number): number => {
    const ch = delim[0];
    const d = delim.length;
    let i = from;
    while (i < s.length) {
      const c = s[i];
      if (c === "\\") {
        i += 2;
      } else if (c === "`") {
        const code = matchCode(s, i);
        i = code ? code.end : i + runLength(s, i, "`");
      } else if (c === "[" && !noLinks && linkAt(i)) {
        i = linkAt(i)!.end;
      } else if (!noLinks && matchUrl(s, i)) {
        i = matchUrl(s, i)!.end;
      } else if (c === ch) {
        const r = runLength(s, i, ch);
        if (r >= d && i > from && !isSpace(s[i - 1])) return i;
        let end = -1;
        if (!isSpace(s[i + r])) {
          if (r >= 2) end = span(ch + ch, i) + 2;
          else if (ch === "*") end = span("*", i) + 1;
        }
        i = end > 1 ? end : i + r;
      } else {
        i++;
      }
    }
    return -1;
  };

  // Where the span opening at i closes, or -1. Spans nested more deeply than anyone
  // writes are left literal, so a long line of openers can't overflow the stack.
  let depth = 0;
  const span = (delim: string, i: number): number => {
    const key = `${i}:${delim}`;
    let found = spans.get(key);
    if (found === undefined) {
      if (depth >= MAX_DEPTH) return -1;
      const next = s[i + delim.length];
      if (isSpace(next) || (delim === "*" && next === "*")) {
        found = -1;
      } else {
        depth++;
        found = closer(delim, i + delim.length);
        depth--;
      }
      spans.set(key, found);
    }
    return found;
  };

  const wrap = (
    type: "bold" | "italic" | "strike",
    from: number,
    to: number,
  ) => {
    flush();
    out.push({ type, children: parseInline(s.slice(from, to), noLinks) });
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      text += s[i + 1];
      i += 2;
    } else if (c === "`") {
      const code = matchCode(s, i);
      if (code) {
        flush();
        out.push({ type: "code", text: code.text });
        i = code.end;
      } else {
        // An unmatched run is literal as a whole, so its backticks don't open anything.
        const r = runLength(s, i, "`");
        text += s.slice(i, i + r);
        i += r;
      }
    } else if (c === "[" && !noLinks && linkAt(i)) {
      const link = linkAt(i)!;
      flush();
      out.push({
        type: "link",
        url: link.url,
        children: parseInline(link.text, true),
      });
      i = link.end;
    } else if (!noLinks && matchAutolink(s, i)) {
      const auto = matchAutolink(s, i)!;
      flush();
      out.push({
        type: "link",
        url: auto.url,
        children: [{ type: "text", text: auto.text }],
      });
      i = auto.end;
    } else if (c === "*" || c === "~") {
      const r = runLength(s, i, c);
      const bold = r >= 2 ? span(c + c, i) : -1;
      const italic = c === "*" && r === 1 ? span("*", i) : -1;
      if (bold >= 0) {
        wrap(c === "*" ? "bold" : "strike", i + 2, bold);
        i = bold + 2;
      } else if (italic >= 0) {
        wrap("italic", i + 1, italic);
        i = italic + 1;
      } else {
        text += c;
        i++;
      }
    } else {
      text += c;
      i++;
    }
  }
  flush();
  return out;
}

// Several lines of text as one run of inline nodes, a "\n" between them. Spans don't cross lines.
export function parseLines(lines: string[]): InlineNode[] {
  const out: InlineNode[] = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push({ type: "text", text: "\n" });
    out.push(...parseInline(line));
  });
  return out;
}

export function inlineText(nodes: InlineNode[]): string {
  return nodes
    .map((n) =>
      n.type === "text" || n.type === "code" ? n.text : inlineText(n.children),
    )
    .join("");
}
