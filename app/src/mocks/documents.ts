import { GraphQLRequestError } from '@/api/graphql';
import type { Document, DocumentFolder, DocumentInput, DocumentsApi } from '@/documents/types';

import { mockAsset } from './uploads';

// An in-memory stand-in for the Documents (beta) API, used with EXPO_PUBLIC_MOCK_AUTH=1.
// It follows the server's rules (quota, Recently deleted for 30 days, one folder level), so
// the screens can be tried without one. State lasts until the app reloads. A seeded PDF
// has no file to open; one added in the app opens from the phone's own copy.

const ME = 'alex.morgan@example.com';
const QUOTA = 2 * 1024 * 1024 * 1024;
const RESTORE_WINDOW = 30 * 86400;

let nextId = 1;
const newId = () => `mock-document-${nextId++}`;
const now = () => Math.floor(Date.now() / 1000);
const delay = () => new Promise((r) => setTimeout(r, 150));

const folders: DocumentFolder[] = [
  { id: 'doc-sops', name: 'SOPs', locationId: 'kiama' },
  { id: 'doc-vehicles', name: 'Vehicles', locationId: 'kiama' },
];

type Row = Omit<Document, 'folder'> & { folderId: string | null; assetId: string | null };
const rows: Row[] = [];

function present(r: Row): Document {
  const folder = folders.find((f) => f.id === r.folderId);
  const { folderId: _folderId, assetId: _assetId, ...rest } = r;
  return { ...rest, folder: folder ? { id: folder.id, name: folder.name } : null };
}

function seed(locationId: string, title: string, hoursAgo: number, over: Partial<Row> = {}): void {
  const at = now() - hoursAgo * 3600;
  rows.push({
    id: newId(),
    kind: 'NOTE',
    title,
    content: '',
    locationId,
    folderId: null,
    assetId: null,
    file: null,
    version: 1,
    createdBy: 'sam.lee@example.com',
    updatedBy: 'sam.lee@example.com',
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    purgeAt: null,
    ...over,
  });
}

seed('kiama', 'Flood rescue SOP', 3, {
  kind: 'PDF',
  folderId: 'doc-sops',
  content: 'Read before any flood rescue deployment.',
  file: { fileName: 'Flood rescue SOP v4.pdf', byteSize: 2_480_000 },
});
seed('kiama', 'Radio procedures', 20, {
  content: '## Channels\n- Ops: channel 1\n- Admin: channel 2\n\nCall sign is **Kiama Base**.',
});
seed('kiama', 'KMA48 service history', 50, {
  kind: 'PDF',
  folderId: 'doc-vehicles',
  file: { fileName: 'KMA48 service history.pdf', byteSize: 640_000 },
});
seed('kiama', 'Old roster', 100, {
  deletedAt: now() - 2 * 86400,
  purgeAt: now() + 28 * 86400,
});
seed('ku-ring-gai', 'Training night plan', 5);

function find(id: string): Row {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new GraphQLRequestError(`Document with ID ${id} missing`, 'NOT_FOUND');
  return row;
}

function live(id: string): Row {
  const row = find(id);
  if (row.deletedAt) throw new GraphQLRequestError(`Document with ID ${id} missing`, 'NOT_FOUND');
  return row;
}

function checkTitle(title: string): string {
  const t = title.trim();
  if (!t) throw new GraphQLRequestError('A document needs a title', 'BAD_REQUEST');
  return t;
}

const usedBytes = (locationId: string) =>
  rows.filter((r) => r.locationId === locationId && !r.deletedAt).reduce((sum, r) => sum + (r.file?.byteSize ?? 0), 0);

function checkRoom(locationId: string, bytes: number): void {
  if (usedBytes(locationId) + bytes > QUOTA) {
    throw new GraphQLRequestError('Your unit’s documents are using all of their space.', 'QUOTA_EXCEEDED');
  }
}

function readyPdf(assetId: string) {
  const asset = mockAsset(assetId);
  if (!asset?.ready) throw new GraphQLRequestError('That file hasn’t finished uploading.', 'BAD_REQUEST');
  return asset;
}

function touch(row: Row): void {
  row.version += 1;
  row.updatedAt = now();
  row.updatedBy = ME;
}

// A live mock document, for the items that link to documents.
export function mockDocumentRow(id: string): Document | undefined {
  const row = rows.find((r) => r.id === id && !r.deletedAt);
  return row ? present(row) : undefined;
}

// The ID of a seeded document, by title. Used to seed links on mock items.
export function mockDocumentIdByTitle(title: string): string {
  const row = rows.find((r) => r.title === title);
  if (!row) throw new Error(`No mock document called ${title}`);
  return row.id;
}

// The local copy of a PDF added in the app, by document ID.
const localFiles = new Map<string, string>();

export const mockDocumentsApi: DocumentsApi = {
  async folders(locationId) {
    await delay();
    return folders.filter((f) => f.locationId === locationId).sort((a, b) => a.name.localeCompare(b.name));
  },

  async documents(locationId, folderId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId && !r.deletedAt && (!folderId || r.folderId === folderId))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(present);
  },

  async deleted(locationId) {
    await delay();
    return rows
      .filter((r) => r.locationId === locationId && r.deletedAt && (r.purgeAt ?? 0) > now())
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
      .map(present);
  },

  async document(id) {
    await delay();
    const row = rows.find((r) => r.id === id && !r.deletedAt);
    return row ? present(row) : null;
  },

  async usage(locationId) {
    await delay();
    return { bytes: usedBytes(locationId), quotaBytes: QUOTA };
  },

  async download(id) {
    await delay();
    const row = live(id);
    const uri = localFiles.get(id);
    if (!row.file || !uri) {
      throw new GraphQLRequestError(
        'This sample PDF has no file in mock mode. Add one to try opening it.',
        'BAD_REQUEST',
      );
    }
    return { url: uri, fileName: row.file.fileName, expiresAt: now() + 3600 };
  },

  async createNote(locationId, input: DocumentInput) {
    await delay();
    const at = now();
    const row: Row = {
      id: newId(),
      kind: 'NOTE',
      title: checkTitle(input.title),
      content: input.content.trim() ? input.content : '',
      locationId,
      folderId: input.folderId,
      assetId: null,
      file: null,
      version: 1,
      createdBy: ME,
      updatedBy: ME,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      purgeAt: null,
    };
    rows.push(row);
    return present(row);
  },

  async createPdf(locationId, assetId, input) {
    await delay();
    const asset = readyPdf(assetId);
    checkRoom(locationId, asset.byteSize);
    const at = now();
    const fileName = `Document ${nextId}.pdf`;
    const row: Row = {
      id: newId(),
      kind: 'PDF',
      title: input.title?.trim() || fileName.replace(/\.pdf$/i, ''),
      content: input.content ?? '',
      locationId,
      folderId: input.folderId ?? null,
      assetId,
      file: { fileName, byteSize: asset.byteSize },
      version: 1,
      createdBy: ME,
      updatedBy: ME,
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      purgeAt: null,
    };
    rows.push(row);
    if (asset.fullUrl) localFiles.set(row.id, asset.fullUrl);
    return present(row);
  },

  async update(id, expectedVersion, input) {
    await delay();
    const row = live(id);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This document was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    row.title = checkTitle(input.title);
    row.content = input.content.trim() ? input.content : '';
    row.folderId = input.folderId;
    touch(row);
    return present(row);
  },

  async replaceFile(id, expectedVersion, assetId) {
    await delay();
    const row = live(id);
    if (row.version !== expectedVersion) {
      throw new GraphQLRequestError('This document was changed by someone else. Refresh and try again.', 'CONFLICT');
    }
    const asset = readyPdf(assetId);
    checkRoom(row.locationId ?? '', asset.byteSize - (row.file?.byteSize ?? 0));
    row.assetId = assetId;
    row.file = { fileName: row.file?.fileName ?? 'document.pdf', byteSize: asset.byteSize };
    if (asset.fullUrl) localFiles.set(row.id, asset.fullUrl);
    touch(row);
    return present(row);
  },

  async remove(id) {
    await delay();
    const row = live(id);
    row.deletedAt = now();
    row.purgeAt = now() + RESTORE_WINDOW;
    touch(row);
  },

  async restore(id) {
    await delay();
    const row = find(id);
    if (!row.deletedAt) throw new GraphQLRequestError(`Document with ID ${id} missing`, 'NOT_FOUND');
    checkRoom(row.locationId ?? '', row.file?.byteSize ?? 0);
    row.deletedAt = null;
    row.purgeAt = null;
    touch(row);
    return present(row);
  },

  async createFolder(locationId, name) {
    await delay();
    const folder = { id: newId(), name: name.trim(), locationId };
    folders.push(folder);
    return folder;
  },

  async renameFolder(id, name) {
    await delay();
    const folder = folders.find((f) => f.id === id);
    if (!folder) throw new GraphQLRequestError(`Document folder with ID ${id} missing`, 'NOT_FOUND');
    folder.name = name.trim();
    return folder;
  },

  async deleteFolder(id) {
    await delay();
    const at = folders.findIndex((f) => f.id === id);
    if (at >= 0) folders.splice(at, 1);
  },
};
