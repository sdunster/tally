import { describe, expect, it } from "vitest";

import { contactFor, dialable, sinceText } from "./contact";
import { add, makePrimary, remove, samePeople, swap } from "./people";

const member = (id: string) => ({ kind: "MEMBER", id, name: id });
const [a, b, c, d] = ["a", "b", "c", "d"].map(member);
const role = { primary: a, secondaries: [b, c] };
const nobody = { primary: null, secondaries: [] };

describe("who is in a role", () => {
  it("makes the first one added primary, and the rest secondaries", () => {
    expect(add(nobody, a)).toEqual({ primary: a, secondaries: [] });
    expect(add(role, d)).toEqual({ primary: a, secondaries: [b, c, d] });
    expect(add(role, b)).toEqual(role);
  });

  it("makes a secondary the primary where there isn't one", () => {
    expect(add({ primary: null, secondaries: [b, c] }, b)).toEqual({
      primary: b,
      secondaries: [c],
    });
  });

  it("moves the next one up when the primary comes off", () => {
    expect(remove(role, a)).toEqual({ primary: b, secondaries: [c] });
    expect(remove(role, c)).toEqual({ primary: a, secondaries: [b] });
    expect(remove({ primary: a, secondaries: [] }, a)).toEqual(nobody);
  });

  it("swaps someone in the same position, never having anyone twice", () => {
    expect(swap(role, a, d)).toEqual({ primary: d, secondaries: [b, c] });
    expect(swap(role, b, d)).toEqual({ primary: a, secondaries: [d, c] });
    expect(swap(role, a, b)).toEqual({ primary: b, secondaries: [c] });
    expect(swap(role, b, c)).toEqual({ primary: a, secondaries: [c] });
    expect(swap(role, b, a)).toEqual({ primary: a, secondaries: [c] });
    expect(swap(role, a, a)).toEqual(role);
  });

  it("trades places with the primary", () => {
    expect(makePrimary(role, c)).toEqual({ primary: c, secondaries: [a, b] });
  });

  it("compares positions, but not the order of secondaries", () => {
    expect(samePeople(role, { primary: a, secondaries: [c, b] })).toBe(true);
    expect(samePeople(role, { primary: b, secondaries: [a, c] })).toBe(false);
    expect(samePeople(role, { primary: a, secondaries: [b] })).toBe(false);
    expect(samePeople(nobody, nobody)).toBe(true);
  });
});

describe("how to reach them", () => {
  const mobiles = new Map([["a", "0491 570 156"]]);
  const contacts = [
    { id: "a", phone: "(02) 5550 2900", phoneCanSms: false, email: "x@y.z" },
  ];

  it("uses a member's mobile, or a contact's details, by kind", () => {
    expect(contactFor(a, mobiles, contacts)).toEqual({
      phone: "0491 570 156",
      sms: true,
    });
    expect(
      contactFor({ kind: "CONTACT", id: "a", name: "" }, mobiles, contacts),
    ).toEqual({ phone: "(02) 5550 2900", sms: false, email: "x@y.z" });
    expect(
      contactFor({ kind: "TEXT", id: null, name: "a" }, mobiles, contacts),
    ).toEqual({});
  });

  it("dials only digits and a leading +", () => {
    expect(dialable("+61 (2) 9999-0000")).toBe("+61299990000");
  });
});

describe("sinceText", () => {
  const at = (iso: string) => Date.parse(iso) / 1000;
  const now = new Date("2026-12-24T01:00:00Z"); // noon in Sydney

  it("is the time today, else the day, in Sydney", () => {
    expect(sinceText(at("2026-12-23T22:05:00Z"), now)).toBe("Since 9:05 am");
    expect(sinceText(at("2026-12-23T12:59:00Z"), now)).toBe("Since Wed 23 Dec");
    expect(sinceText(at("2025-11-03T00:00:00Z"), now)).toBe(
      "Since Mon 3 Nov 2025",
    );
  });
});
