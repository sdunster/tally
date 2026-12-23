import {
  Environment,
  Network,
  RecordSource,
  Store,
  type Variables,
} from "relay-runtime";
import { describe, expect, it } from "vitest";

import { MutationFieldError } from "../../lib/relayErrors";
import { DocumentActions, type Fields } from "./actions";
import { difference } from "./difference";
import { checkPdf, formatBytes, readTextFile } from "./files";
import { deletedLine, snippet, titleMatches } from "./format";

describe("files", () => {
  it("words sizes as the app does", () => {
    expect(formatBytes(1)).toBe("1 byte");
    expect(formatBytes(2_480_000)).toBe("2.4 MB");
    expect(formatBytes(2 * 1024 ** 3)).toBe("2 GB");
  });

  it("takes only what is really a PDF", async () => {
    const pdf = await checkPdf(new File(["%PDF-1.7 …"], "Plan.pdf"));
    expect(pdf.type).toBe("application/pdf");
    await expect(
      checkPdf(new File(["hello"], "a.pdf", { type: "application/pdf" })),
    ).rejects.toThrow("isn't a PDF");
    await expect(checkPdf(new File([], "a.pdf"))).rejects.toThrow("empty");
  });

  it("makes a note of a text file", async () => {
    expect(
      await readTextFile(new File(["\uFEFF# Hi\r\nthere"], "Radio notes.md")),
    ).toEqual({ title: "Radio notes", content: "# Hi\nthere" });
    await expect(
      readTextFile(new File([new Uint8Array([0xff, 0xfe])], "a.txt")),
    ).rejects.toThrow("UTF-8");
    await expect(
      readTextFile(new File(["a".repeat(20_001)], "a.txt")),
    ).rejects.toThrow("20,001 characters");
    await expect(readTextFile(new File(["a"], "a.docx"))).rejects.toThrow(
      "Only .txt and .md",
    );
  });
});

describe("wording", () => {
  it("shows the first line that says something", () => {
    expect(snippet("\n## **Keys**\n\nIn the safe")).toBe("Keys");
    expect(snippet(" \n")).toBeNull();
  });

  it("matches titles whatever their case", () => {
    expect(titleMatches("Flood plan", " PLAN ")).toBe(true);
    expect(titleMatches("Flood plan", "fire")).toBe(false);
  });

  it("says how long is left to restore it", () => {
    const day = 86_400;
    const now = 100 * day;
    expect(deletedLine(now - 60, now + 30 * day - 60, now)).toBe(
      "Deleted today, 30 days left",
    );
    expect(deletedLine(now - 29 * day, now + day, now)).toBe(
      "Deleted 29 days ago, 1 day left",
    );
  });
});

describe("difference", () => {
  it.each([
    ["one two", "one **two**"],
    ["aa", "aaa"],
    ["- a\n- ", "- a\n"],
    ["", "x"],
  ])("turns %j into %j", (from, to) => {
    const { start, end, insert } = difference(from, to);
    expect(from.slice(0, start) + insert + from.slice(end)).toBe(to);
  });
});

const conflictError = () =>
  new MutationFieldError([
    { message: "Changed", extensions: { code: "CONFLICT" } } as {
      message: string;
    },
  ]);

describe("saving an edit", () => {
  const base = { title: "Plan", content: "Old", folderId: null, version: 3 };
  const mine: Fields = { title: "Plan", content: "Mine", folderId: null };

  /** An API whose document has moved on to version 4, with these changes. */
  function api(changes: { content?: string }, deleted = false) {
    const sent: Variables[] = [];
    const environment = new Environment({
      network: Network.create((request, variables) => {
        const document = {
          __typename: "Document",
          id: "d",
          locationId: "u",
          kind: "NOTE",
          folder: null,
          file: null,
          createdAt: 1,
          createdBy: null,
          updatedAt: 2,
          updatedBy: null,
          ...base,
          ...changes,
          version: 4,
        };
        if (request.operationKind !== "mutation")
          return Promise.resolve({
            data: { document: deleted ? null : document },
          });
        sent.push(variables);
        if (variables.expectedVersion !== 4)
          return Promise.reject(conflictError());
        return Promise.resolve({ data: { updateDocument: document } });
      }),
      store: new Store(new RecordSource()),
    });
    return { actions: new DocumentActions(environment, "u"), sent };
  }

  it("goes through when only something else has changed", async () => {
    const { actions, sent } = api({});
    expect(await actions.save("d", base, mine)).toEqual({ type: "saved" });
    expect(sent.map((v) => v.expectedVersion)).toEqual([3, 4]);
    expect(sent[1]).toMatchObject({ content: "Mine", folderId: null });
  });

  it("never writes over someone else's text", async () => {
    const { actions, sent } = api({ content: "Theirs" });
    expect(await actions.save("d", base, mine)).toEqual({
      type: "conflict",
      latest: { ...base, content: "Theirs", version: 4 },
    });
    expect(sent).toHaveLength(1);
  });

  it("says so when it has been deleted", async () => {
    const { actions } = api({}, true);
    await expect(actions.save("d", base, mine)).rejects.toThrow("deleted");
  });
});
