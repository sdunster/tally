/** Files picked from this computer: checking them, and wording for their size. */
import { MAX_BYTES } from "../meetings/uploads";

/** The API's limits on a document's title and text. */
export const MAX_TITLE = 200;
export const MAX_CONTENT = 20_000;

/** "193 bytes", "48 KB", "2.4 MB", as in the app (app/src/documents/format.ts). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} byte${bytes === 1 ? "" : "s"}`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1).replace(/\.0$/, "") : Math.round(value)} ${units[unit]}`;
}

/** The file to upload as a PDF, once it is known to be one. */
export async function checkPdf(file: File): Promise<File> {
  if (file.size === 0) throw new Error("That file is empty.");
  if (file.size > MAX_BYTES)
    throw new Error(
      `That PDF is ${formatBytes(file.size)}. The most a file can be is ${formatBytes(MAX_BYTES)}.`,
    );
  const head = await file.slice(0, 5).text();
  if (head !== "%PDF-") throw new Error("That file isn't a PDF.");
  // The browser may not have known its type.
  return new File([file], file.name, { type: "application/pdf" });
}

/** A new note's title and text, from a text file. */
export interface ImportedText {
  title: string;
  content: string;
}

export async function readTextFile(file: File): Promise<ImportedText> {
  if (!/\.(txt|md|markdown)$/i.test(file.name))
    throw new Error(
      "Only .txt and .md files can be imported. Add a PDF as a PDF.",
    );
  const most = MAX_CONTENT.toLocaleString("en-AU");
  if (file.size > MAX_CONTENT * 4)
    throw new Error(
      `That file is too long. A note can have at most ${most} characters.`,
    );
  // Leaves a byte order mark behind, and marks what isn't UTF-8 with U+FFFD.
  const content = new TextDecoder()
    .decode(await file.arrayBuffer())
    .replace(/\r\n?/g, "\n");
  if (content.includes("\uFFFD"))
    throw new Error(
      "That file isn't plain text in UTF-8, so it can't be imported.",
    );
  if (content.length > MAX_CONTENT)
    throw new Error(
      `That file has ${content.length.toLocaleString("en-AU")} characters. A note can have at most ${most}.`,
    );
  const title = file.name.replace(/\.(txt|md|markdown)$/i, "").trim();
  return { title: (title || "Imported note").slice(0, MAX_TITLE), content };
}
