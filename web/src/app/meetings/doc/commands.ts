/**
 * The shortcuts typed in a bullet: `/task` and the like attach something, `/by` or
 * `@name` says whose item it is.
 */
import { matches, NOBODY, type Party } from "../parties";
import { KINDS, type Kind } from "./attachments";

export interface Command {
  /** What is typed, without the slash. */
  readonly name: string;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly action: { type: "attach"; kind: Kind } | { type: "owner" };
}

export const COMMANDS: readonly Command[] = [
  ...KINDS.map((k) => ({
    name: k.command,
    label: k.label,
    aliases: k.aliases,
    action: { type: "attach" as const, kind: k.kind },
  })),
  {
    name: "by",
    label: "Whose item it is",
    aliases: ["owner", "who", "from"],
    action: { type: "owner" },
  },
];

/** A shortcut being typed: `text.slice(start, end)`, its sign first. */
export interface Trigger {
  readonly sign: "/" | "@";
  readonly query: string;
  readonly start: number;
  readonly end: number;
}

/**
 * The shortcut the caret is at the end of. The sign must start a word, so "and/or",
 * dates and email addresses are only text.
 */
export function findTrigger(text: string, caret: number): Trigger | null {
  const match = /(?:^|\s)([/@])([^\s/@]*)$/.exec(text.slice(0, caret));
  if (!match) return null;
  const [, sign, query] = match;
  return {
    sign: sign as Trigger["sign"],
    query,
    start: caret - query.length - 1,
    end: caret,
  };
}

/** `text` without the shortcut, and where the caret goes. */
export function withoutTrigger(
  text: string,
  { start, end }: Trigger,
): { text: string; caret: number } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  return {
    // Not two spaces where it was between two words.
    text: before + (/\s$/.test(before) ? after.replace(/^ /, "") : after),
    caret: start,
  };
}

const names = (c: Command) => [c.name, ...c.aliases];

/** The commands `query` is the start of, those it starts by name first. */
export function matchCommands(query: string): Command[] {
  const q = query.toLowerCase();
  const byName = COMMANDS.filter((c) => c.name.startsWith(q));
  return [
    ...byName,
    ...COMMANDS.filter(
      (c) => !byName.includes(c) && names(c).some((n) => n.startsWith(q)),
    ),
  ];
}

/**
 * The command a space after `query` runs: the one it names in full ("task", "tasks"),
 * or the only one that two or more letters could be the start of ("cal").
 */
export function commandFor(query: string): Command | null {
  const q = query.toLowerCase();
  const named = COMMANDS.find((c) =>
    names(c).some((n) => q === n || q === `${n}s`),
  );
  if (named) return named;
  const found = q.length >= 2 ? matchCommands(q) : [];
  return found.length === 1 ? found[0] : null;
}

const MAX_PEOPLE = 8;

/**
 * The people `query` could mean, those with a name starting with it first, then
 * {@link NOBODY}, then the query itself as a name, for someone who is on no list.
 */
export function matchPeople(people: readonly Party[], query: string): Party[] {
  const q = query.toLowerCase();
  const starts = (p: Party) =>
    p.name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.startsWith(q));
  const found = people.filter((p) => matches(p.name, query));
  const ranked = [
    ...[...found.filter(starts), ...found.filter((p) => !starts(p))].slice(
      0,
      MAX_PEOPLE,
    ),
    ...(starts(NOBODY) ? [NOBODY] : []),
  ];
  return q && ![...found, NOBODY].some((p) => p.name.toLowerCase() === q)
    ? [...ranked, { kind: "TEXT", id: null, name: query }]
    : ranked;
}
