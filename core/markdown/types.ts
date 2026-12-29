// The nodes the Notes Markdown subset parses into. See parse.ts for the rules.

export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'bold'; children: InlineNode[] }
  | { type: 'italic'; children: InlineNode[] }
  | { type: 'strike'; children: InlineNode[] }
  | { type: 'code'; text: string }
  // `url` is always http(s), mailto or tel. Autolinks are links whose children are the typed text.
  | { type: 'link'; url: string; children: InlineNode[] };

export type ListItem = {
  // 0, or 1 for a nested item (a marker indented by two or more spaces).
  depth: 0 | 1;
  // The number as typed ("3") for a numbered item; null for a bullet.
  number: string | null;
  children: InlineNode[];
  raw: string;
};

// Every block keeps the source text it came from in `raw`, so a renderer that doesn't
// know a block type can still show it.
export type Block =
  | { type: 'paragraph'; children: InlineNode[]; raw: string }
  | { type: 'heading'; level: 1 | 2; children: InlineNode[]; raw: string }
  | { type: 'list'; items: ListItem[]; raw: string }
  | { type: 'quote'; children: InlineNode[]; raw: string }
  // `text` is what's between the fences, literal.
  | { type: 'code'; text: string; raw: string }
  // A line that is exactly `![alt](target)`. See classifyImage for what to do with it.
  | { type: 'image'; alt: string; target: string; raw: string };
