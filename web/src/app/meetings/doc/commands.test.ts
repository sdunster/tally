import { describe, expect, it } from "vitest";

import {
  commandFor,
  findTrigger,
  matchCommands,
  matchPeople,
  withoutTrigger,
} from "./commands";

const at = (text: string) => findTrigger(text, text.length);

describe("findTrigger", () => {
  it("finds a shortcut that starts a word", () => {
    expect(at("/ta")).toMatchObject({ sign: "/", query: "ta", start: 0 });
    expect(at("Truck keys @sa")).toMatchObject({ sign: "@", query: "sa" });
    expect(at("First line\n/")).toMatchObject({ sign: "/", query: "" });
  });

  it("leaves ordinary slashes and at signs alone", () => {
    for (const text of ["and/or", "12/12", "sam@example.com", "/task now"])
      expect(at(text)).toBeNull();
  });

  it("looks only before the caret", () => {
    expect(findTrigger("/ta later", 3)).toMatchObject({ query: "ta", end: 3 });
    expect(findTrigger("/ta later", 9)).toBeNull();
  });
});

it("withoutTrigger takes it out and closes the gap", () => {
  const text = "Truck @sam keys";
  expect(withoutTrigger(text, findTrigger(text, 10)!)).toEqual({
    text: "Truck keys",
    caret: 6,
  });
});

describe("commands", () => {
  it("match by the start of a name or another word for it", () => {
    expect(matchCommands("ta").map((c) => c.name)).toEqual(["task"]);
    expect(matchCommands("ev").map((c) => c.name)).toEqual(["calendar"]);
    expect(matchCommands("")).toHaveLength(8);
    expect(matchCommands("zz")).toEqual([]);
  });

  it("run on a space when they can be told apart", () => {
    expect(commandFor("tasks")?.name).toBe("task");
    expect(commandFor("owner")?.name).toBe("by");
    expect(commandFor("cal")?.name).toBe("calendar");
    expect(commandFor("t")).toBeNull();
    expect(commandFor("")).toBeNull();
    expect(commandFor("nothing")).toBeNull();
  });
});

describe("matchPeople", () => {
  const people = [
    { kind: "MEMBER", id: "1", name: "Alisa Brown" },
    { kind: "MEMBER", id: "2", name: "Sam Green" },
    { kind: "CONTACT", id: "3", name: "Duty phone" },
  ];

  it("puts names that start with it first, then the name as typed", () => {
    expect(matchPeople(people, "sa").map((p) => p.name)).toEqual([
      "Sam Green",
      "Alisa Brown",
      "sa",
    ]);
  });

  it("does not offer to make up a name that is on the list", () => {
    expect(matchPeople(people, "sam green").map((p) => p.kind)).toEqual([
      "MEMBER",
    ]);
    expect(matchPeople(people, "")).toHaveLength(4);
  });

  it("offers nobody, after the people", () => {
    const names = (query: string) =>
      matchPeople(people, query).map((p) => p.name);
    expect(names("").at(-1)).toBe("Nobody");
    expect(names("no")).toEqual(["Nobody", "no"]);
    expect(names("nobody")).toEqual(["Nobody"]);
    expect(names("sam")).not.toContain("Nobody");
  });
});
