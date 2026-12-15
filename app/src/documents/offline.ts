import { byName, type OfflineReads } from '@/offline/reads';

import type { Document, DocumentFolder, DocumentsApi } from './types';

// Documents with their folder's current name: renaming or deleting a folder doesn't change
// the documents' own records.
async function current(reads: OfflineReads, locationId: string, documents: Document[]): Promise<Document[]> {
  const stored = await reads.list<DocumentFolder>('DOCUMENT_FOLDER', locationId);
  if (!stored) return documents;
  const folders = new Map(stored.map((f) => [f.id, f]));
  return documents.map((d) => {
    const folder = d.folder && folders.get(d.folder.id);
    return { ...d, folder: folder ? { id: folder.id, name: folder.name } : null };
  });
}

// The Documents API, reading folders, notes with their text and PDFs' details from the
// offline copy without a connection. A PDF's file still needs one.
export function offlineDocuments(api: DocumentsApi, reads: OfflineReads): DocumentsApi {
  return {
    folders: (locationId) =>
      reads.read(
        () => api.folders(locationId),
        async () => (await reads.list<DocumentFolder>('DOCUMENT_FOLDER', locationId))?.sort(byName((f) => f.name)),
      ),
    documents: (locationId, folderId) =>
      reads.read(
        () => api.documents(locationId, folderId),
        async () => {
          const documents = await reads.list<Document>('DOCUMENT', locationId);
          const shown = documents
            ?.filter((d) => !folderId || d.folder?.id === folderId)
            .sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1));
          return shown && current(reads, locationId, shown);
        },
      ),
    document: (id) =>
      reads.read(
        () => api.document(id),
        async () => {
          const document = await reads.one<Document>('DOCUMENT', id);
          if (!document?.locationId) return document;
          return (await current(reads, document.locationId, [document]))[0];
        },
      ),
    deleted: (locationId) => reads.needsServer(() => api.deleted(locationId)),
    usage: (locationId) => reads.needsServer(() => api.usage(locationId)),
    download: (id) => reads.needsServer(() => api.download(id)),
    createNote: (...args) => reads.save('DOCUMENT', () => api.createNote(...args)),
    createPdf: (...args) => reads.save('DOCUMENT', () => api.createPdf(...args)),
    update: (...args) => reads.save('DOCUMENT', () => api.update(...args)),
    replaceFile: (...args) => reads.save('DOCUMENT', () => api.replaceFile(...args)),
    remove: (id) => reads.remove('DOCUMENT', id, () => api.remove(id)),
    restore: (id) => reads.save('DOCUMENT', () => api.restore(id)),
    createFolder: (...args) => reads.save('DOCUMENT_FOLDER', () => api.createFolder(...args)),
    renameFolder: (...args) => reads.save('DOCUMENT_FOLDER', () => api.renameFolder(...args)),
    deleteFolder: (id) => reads.remove('DOCUMENT_FOLDER', id, () => api.deleteFolder(id)),
  };
}
