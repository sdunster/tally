import type { ReactNode } from "react";

import {
  classifyImage,
  parseInline,
  parseMarkdown,
  type Block,
  type InlineNode,
} from "../../lib/markdown";

function inline(nodes: readonly InlineNode[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "text":
        return n.text;
      case "bold":
        return <strong key={i}>{inline(n.children)}</strong>;
      case "italic":
        return <em key={i}>{inline(n.children)}</em>;
      case "strike":
        return <s key={i}>{inline(n.children)}</s>;
      case "code":
        return (
          <code key={i} className="rounded bg-surface-sunken px-1">
            {n.text}
          </code>
        );
      case "link":
        // The parser only makes links to http(s), mailto and tel.
        return (
          <a
            key={i}
            href={n.url}
            target="_blank"
            rel="noreferrer"
            className="text-navy underline"
          >
            {inline(n.children)}
          </a>
        );
    }
  });
}

/** `end` goes after the last of its text, on the same line where it has lines. */
function block(b: Block, key: number, end: ReactNode = null): ReactNode {
  switch (b.type) {
    case "paragraph":
      return (
        <p key={key} className="m-0 whitespace-pre-wrap">
          {inline(b.children)}
          {end}
        </p>
      );
    case "heading":
      return (
        <h3
          key={key}
          className={`m-0 font-semibold ${b.level === 1 ? "text-[1.25em]" : "text-[1.1em]"}`}
        >
          {inline(b.children)}
          {end}
        </h3>
      );
    case "list":
      return (
        <ul key={key} className="m-0 flex list-none flex-col gap-1 p-0">
          {b.items.map((item, i) => (
            <li
              key={i}
              className={`flex gap-[0.5em] ${item.depth ? "pl-[1.5em]" : ""}`}
            >
              <span className="shrink-0 text-ink-muted">
                {item.number ? `${item.number}.` : "•"}
              </span>
              <span className="min-w-0">
                {inline(item.children)}
                {i === b.items.length - 1 && end}
              </span>
            </li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote
          key={key}
          className="m-0 border-l-4 border-line pl-4 whitespace-pre-wrap text-ink-muted"
        >
          {inline(b.children)}
        </blockquote>
      );
    case "code":
      return (
        <pre
          key={key}
          className="m-0 overflow-x-auto rounded-lg bg-surface-raised p-3"
        >
          {b.text}
        </pre>
      );
    case "image": {
      // Remote images are never loaded, as in the app.
      const target = classifyImage(b.target);
      return (
        <p key={key} className="m-0">
          {target.kind === "link" ? (
            <a
              href={target.url}
              target="_blank"
              rel="noreferrer"
              className="text-navy underline"
            >
              {b.alt || target.url}
            </a>
          ) : (
            b.raw
          )}
        </p>
      );
    }
  }
}

/** Tally's Markdown, sized by the text around it, with `end` after the last word. */
export default function Markdown({
  text,
  end,
}: {
  text: string;
  end?: ReactNode;
}) {
  const blocks = parseMarkdown(text);
  const last = blocks.at(-1)?.type;
  const inLine = last === "paragraph" || last === "heading" || last === "list";
  return (
    <div className="flex flex-col gap-[0.6em] wrap-break-word">
      {blocks.map((b, i) =>
        block(b, i, inLine && i === blocks.length - 1 ? end : null),
      )}
      {!inLine && end && <p className="m-0">{end}</p>}
    </div>
  );
}

/** One line of it: emphasis and links, no blocks. */
export function InlineMarkdown({ text }: { text: string }) {
  return <>{inline(parseInline(text))}</>;
}
