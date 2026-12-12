import { describe, expect, it } from "vitest";

import {
  canSave,
  escapeMarkdown,
  initialText,
  isDirty,
  MAX_TEXT,
  splitTopic,
  textReducer,
  topicTitle,
  type TextEvent,
  type TextState,
} from "./textState";
import { toPlainText } from "../../lib/markdown";

const after = (start: TextState, ...events: TextEvent[]) =>
  events.reduce(textReducer, start);

describe("textReducer", () => {
  it("keeps what is typed while a save is under way", () => {
    const s = after(
      initialText("a"),
      { type: "edit", text: "ab" },
      { type: "sending" },
      { type: "edit", text: "abc" },
      { type: "saved" },
    );
    expect(s).toMatchObject({ text: "abc", saved: "ab", sending: null });
    expect(canSave(s)).toBe(true);
  });

  it("takes someone else's text only when nothing is being written", () => {
    expect(after(initialText("a"), { type: "remote", text: "b" }).text).toBe(
      "b",
    );
    const typing = after(
      initialText("a"),
      { type: "edit", text: "mine" },
      { type: "remote", text: "theirs" },
    );
    // Still saving over "a", so the save finds the conflict.
    expect(typing).toMatchObject({ text: "mine", saved: "a" });
  });

  it("asks before replacing someone else's text", () => {
    const s = after(
      initialText("a"),
      { type: "edit", text: "mine" },
      { type: "sending" },
      { type: "conflicted", text: "theirs" },
    );
    expect(s).toMatchObject({ text: "mine", conflict: true });
    expect(canSave(s)).toBe(false);
    expect(canSave(after(s, { type: "keepMine" }))).toBe(true);
    const theirs = after(s, { type: "useTheirs" });
    expect(theirs.text).toBe("theirs");
    expect(isDirty(theirs)).toBe(false);
  });

  it("keeps the text when a save fails, to try again", () => {
    const s = after(
      initialText("a"),
      { type: "edit", text: "ab" },
      { type: "sending" },
      { type: "failed" },
    );
    expect(s).toMatchObject({ text: "ab", failed: true });
    expect(canSave(s)).toBe(true);
  });

  it("starts from a draft, and won't save text that is too long", () => {
    expect(isDirty(initialText("a", "a draft"))).toBe(true);
    expect(canSave(initialText("a", "x".repeat(MAX_TEXT + 1)))).toBe(false);
  });
});

describe("splitTopic", () => {
  it("takes the first line as the title, without its markup", () => {
    expect(splitTopic("\n# **Vehicles**\n\n- Book it in\n")).toEqual({
      title: "Vehicles",
      body: "- Book it in\n",
    });
    expect(splitTopic("  \n")).toEqual({ title: "", body: "" });
  });
});

it("names a topic by its text, else what it links, else its number", () => {
  expect(topicTitle("Roster\nmore", ["Task"], 2)).toBe("Roster");
  expect(topicTitle("", [undefined, "Book service"], 2)).toBe("Book service");
  expect(topicTitle("", [], 2)).toBe("Topic 2");
});

it("escapes a name so it shows as typed", () => {
  expect(escapeMarkdown("Boat training")).toBe("Boat training");
  for (const name of ["# 1 pump", "Order *new* rope", "- dash", "a\\*b"])
    expect(toPlainText(escapeMarkdown(name))).toBe(name);
});
