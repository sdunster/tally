// Mirrors the API's Documents (beta) GraphQL types. Timestamps are Unix seconds.

export type DocumentLocation = { id: string; name: string };

export type DocumentFolder = { id: string; name: string; locationId: string | null };

export type DocumentKind = 'NOTE' | 'PDF';

export type Document = {
  id: string;
  kind: DocumentKind;
  title: string;
  // Markdown (the subset in @tally/core/markdown): a note's text, or a PDF's description.
  content: string;
  locationId: string | null;
  folder: { id: string; name: string } | null;
  // A PDF's file; null for a note.
  file: { fileName: string; byteSize: number } | null;
  version: number;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  purgeAt: number | null;
};

// The editable fields. Every field is sent on save, so a null folder takes it out of its folder.
export type DocumentInput = {
  title: string;
  content: string;
  folderId: string | null;
};

export type DocumentUsage = { bytes: number; quotaBytes: number };

// A link that opens a PDF for a short while. `url` may be relative to the API origin.
export type DocumentDownload = { url: string; fileName: string; expiresAt: number };

export type DocumentsApi = {
  folders(locationId: string): Promise<DocumentFolder[]>;
  // Most recently changed first.
  documents(locationId: string, folderId: string | null): Promise<Document[]>;
  // Recently deleted, most recently deleted first.
  deleted(locationId: string): Promise<Document[]>;
  document(id: string): Promise<Document | null>;
  usage(locationId: string): Promise<DocumentUsage>;
  download(id: string): Promise<DocumentDownload>;
  createNote(locationId: string, input: DocumentInput): Promise<Document>;
  // `assetId` is a ready PDF upload. Without a title, the PDF is titled after its file.
  createPdf(locationId: string, assetId: string, input: Partial<DocumentInput>): Promise<Document>;
  update(id: string, expectedVersion: number, input: DocumentInput): Promise<Document>;
  replaceFile(id: string, expectedVersion: number, assetId: string): Promise<Document>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<Document>;
  createFolder(locationId: string, name: string): Promise<DocumentFolder>;
  renameFolder(id: string, name: string): Promise<DocumentFolder>;
  deleteFolder(id: string): Promise<void>;
};
