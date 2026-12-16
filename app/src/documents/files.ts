import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { openedPdfs } from '@/offline/disk';
import { DEFAULT_RETRY_DELAYS_MS, MAX_UPLOAD_BYTES, resolveApiUrl, withRetries } from '@/uploads';
import { withFileBytes } from '@/uploads/bytes';
import type { UploadsApi } from '@/uploads/types';

import { formatBytes } from './format';
import type { Document, DocumentsApi } from './types';

export { formatBytes };

export const PDF = 'application/pdf';

// The API's limit on a document's text, which an imported file must fit in.
export const MAX_TEXT_CHARS = 20000;

// A PDF the member picked from Files, checked as one by its first bytes.
export type PickedPdf = { uri: string; fileName: string; byteSize: number };

// A refusal the member can act on, worded for them.
export class DocumentFileError extends Error {}

// Whether the first bytes are a PDF's header.
export function isPdfHeader(head: Uint8Array): boolean {
  const magic = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  return head.length >= magic.length && magic.every((b, i) => head[i] === b);
}

// Opens Files for one PDF. Null if the member cancelled.
export async function pickPdf(): Promise<PickedPdf | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: PDF, copyToCacheDirectory: true });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const { size, head } = await withFileBytes(asset.uri, async (source) => ({
    size: source.size,
    head: await source.read(0, 5),
  }));
  if (!isPdfHeader(head)) throw new DocumentFileError('That file isn’t a PDF.');
  if (size === 0) throw new DocumentFileError('That file is empty.');
  if (size > MAX_UPLOAD_BYTES) {
    throw new DocumentFileError(
      `That PDF is ${formatBytes(size)}. The most a file can be is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
    );
  }
  return { uri: asset.uri, fileName: asset.name, byteSize: size };
}

// Sends a picked PDF to storage and completes the upload. Returns the ready asset's ID,
// for `createPdf` or `replaceFile`.
export async function uploadPdf(
  uploads: UploadsApi,
  locationId: string,
  pdf: PickedPdf,
  options: { onProgress?: (fraction: number) => void; retryDelaysMs?: number[] } = {},
): Promise<string> {
  const { onProgress, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS } = options;
  // Not retried: it counts against the member's daily limit.
  const upload = await uploads.createAssetUpload({
    locationId,
    contentType: PDF,
    byteSize: pdf.byteSize,
    filename: pdf.fileName,
  });
  await withRetries(
    () => uploads.postUpload(upload, { uri: pdf.uri, name: pdf.fileName, type: PDF }, { onProgress }),
    retryDelaysMs,
  );
  const asset = await withRetries(() => uploads.completeAssetUpload(upload.asset.id), retryDelaysMs);
  return asset.id;
}

// Text from a .txt or .md file, as a new note's title and content. Only UTF-8 is read.
export type ImportedText = { title: string; content: string };

export function textToNote(fileName: string, text: string): ImportedText {
  // A UTF-8 byte order mark, and Windows line endings, are left behind.
  const content = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (content.includes('�')) {
    throw new DocumentFileError('That file isn’t plain text in UTF-8, so it can’t be imported.');
  }
  if (content.length > MAX_TEXT_CHARS) {
    throw new DocumentFileError(
      `That file has ${content.length.toLocaleString('en-AU')} characters. A note can have at most ${MAX_TEXT_CHARS.toLocaleString('en-AU')}.`,
    );
  }
  const title = fileName.replace(/\.(txt|md|markdown)$/i, '').trim() || 'Imported note';
  return { title: title.slice(0, 200), content };
}

// Opens Files for one text file and reads it. Null if the member cancelled.
export async function pickTextFile(): Promise<ImportedText | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/plain', 'text/markdown', 'text/x-markdown', 'public.plain-text'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  if (!/\.(txt|md|markdown)$/i.test(asset.name)) {
    throw new DocumentFileError('Only .txt and .md files can be imported. Add a PDF as a PDF.');
  }
  // Read as bytes so invalid UTF-8 shows up as U+FFFD rather than being guessed at.
  const bytes = await new File(asset.uri).bytes();
  if (bytes.length > MAX_TEXT_CHARS * 4) {
    throw new DocumentFileError(
      `That file is too long. A note can have at most ${MAX_TEXT_CHARS.toLocaleString('en-AU')} characters.`,
    );
  }
  return textToNote(asset.name, new TextDecoder('utf-8').decode(bytes));
}

// Shows a PDF document's file: Quick Look on iOS, the phone's PDF viewer on Android. It's
// opened from the cache, where it's named after the file so a viewer that shows the name
// shows the right one. It gets there from the offline copy (`saved`) if there is one, or
// else is downloaded; the link from the API works for an hour, so it's asked for each time.
export async function openPdf(api: DocumentsApi, document: Document, saved?: string): Promise<void> {
  const dir = openedPdfs();
  if (!dir.exists) dir.create({ intermediates: true });
  const safeName = (document.file?.fileName ?? `${document.title}.pdf`).replace(/[/\\:]/g, '_');
  const target = new File(dir, `${document.id}-${document.version}-${safeName}`);
  if (!target.exists) {
    const source = saved ?? resolveApiUrl((await api.download(document.id)).url);
    // A local file (a mock's, too) is copied rather than downloaded.
    if (source.startsWith('file:')) await new File(source).copy(target);
    else await File.downloadFileAsync(source, target, { idempotent: true });
  }
  await File.preview(target, { title: document.title, mimeType: PDF });
}
