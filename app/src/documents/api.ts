import type { GraphQLRequest } from '@/api/graphql';

import type { Document, DocumentDownload, DocumentFolder, DocumentInput, DocumentsApi, DocumentUsage } from './types';

export const DOCUMENT_FIELDS = `
  id kind title content locationId version
  folder { id name }
  file { fileName byteSize }
  createdBy updatedBy createdAt updatedAt deletedAt purgeAt
`;

export const FOLDER_FIELDS = 'id name locationId';

// The Documents (beta) API (`documents`, `createDocument`, …).
export function createDocumentsApi(request: GraphQLRequest): DocumentsApi {
  return {
    async folders(locationId) {
      const data = await request<{ documentFolders: DocumentFolder[] }>(
        `query TallyDocumentFolders($locationId: ID!) { documentFolders(locationId: $locationId) { ${FOLDER_FIELDS} } }`,
        { locationId },
      );
      return data.documentFolders;
    },

    async documents(locationId, folderId) {
      const data = await request<{ documents: Document[] }>(
        `query TallyDocuments($locationId: ID!, $folderId: ID) {
          documents(locationId: $locationId, folderId: $folderId) { ${DOCUMENT_FIELDS} }
        }`,
        { locationId, folderId },
      );
      return data.documents;
    },

    async deleted(locationId) {
      const data = await request<{ deletedDocuments: Document[] }>(
        `query TallyDeletedDocuments($locationId: ID!) { deletedDocuments(locationId: $locationId) { ${DOCUMENT_FIELDS} } }`,
        { locationId },
      );
      return data.deletedDocuments;
    },

    async document(id) {
      const data = await request<{ document: Document | null }>(
        `query TallyDocument($id: ID!) { document(id: $id) { ${DOCUMENT_FIELDS} } }`,
        { id },
      );
      return data.document;
    },

    async usage(locationId) {
      const data = await request<{ documentUsage: DocumentUsage }>(
        `query TallyDocumentUsage($locationId: ID!) { documentUsage(locationId: $locationId) { bytes quotaBytes } }`,
        { locationId },
      );
      return data.documentUsage;
    },

    async download(id) {
      const data = await request<{ documentDownload: DocumentDownload }>(
        `query TallyDocumentDownload($id: ID!) { documentDownload(id: $id) { url fileName expiresAt } }`,
        { id },
      );
      return data.documentDownload;
    },

    async createNote(locationId, input: DocumentInput) {
      const data = await request<{ createDocument: Document }>(
        `mutation TallyCreateDocument($locationId: ID!, $title: String!, $content: String, $folderId: ID) {
          createDocument(locationId: $locationId, title: $title, content: $content, folderId: $folderId) { ${DOCUMENT_FIELDS} }
        }`,
        { locationId, ...input },
      );
      return data.createDocument;
    },

    async createPdf(locationId, assetId, input) {
      const data = await request<{ createDocument: Document }>(
        `mutation TallyCreatePdfDocument($locationId: ID!, $assetId: ID!, $title: String, $content: String, $folderId: ID) {
          createDocument(locationId: $locationId, assetId: $assetId, title: $title, content: $content, folderId: $folderId) {
            ${DOCUMENT_FIELDS}
          }
        }`,
        {
          locationId,
          assetId,
          title: input.title ?? null,
          content: input.content ?? null,
          folderId: input.folderId ?? null,
        },
      );
      return data.createDocument;
    },

    async update(id, expectedVersion, input: DocumentInput) {
      const data = await request<{ updateDocument: Document }>(
        `mutation TallyUpdateDocument($id: ID!, $expectedVersion: Int!, $title: String!, $content: String, $folderId: ID) {
          updateDocument(id: $id, expectedVersion: $expectedVersion, title: $title, content: $content, folderId: $folderId) {
            ${DOCUMENT_FIELDS}
          }
        }`,
        { id, expectedVersion, ...input },
      );
      return data.updateDocument;
    },

    async replaceFile(id, expectedVersion, assetId) {
      const data = await request<{ replaceDocumentFile: Document }>(
        `mutation TallyReplaceDocumentFile($id: ID!, $expectedVersion: Int!, $assetId: ID!) {
          replaceDocumentFile(id: $id, expectedVersion: $expectedVersion, assetId: $assetId) { ${DOCUMENT_FIELDS} }
        }`,
        { id, expectedVersion, assetId },
      );
      return data.replaceDocumentFile;
    },

    async remove(id) {
      await request('mutation TallyDeleteDocument($id: ID!) { deleteDocument(id: $id) { id } }', { id });
    },

    async restore(id) {
      const data = await request<{ restoreDocument: Document }>(
        `mutation TallyRestoreDocument($id: ID!) { restoreDocument(id: $id) { ${DOCUMENT_FIELDS} } }`,
        { id },
      );
      return data.restoreDocument;
    },

    async createFolder(locationId, name) {
      const data = await request<{ createDocumentFolder: DocumentFolder }>(
        `mutation TallyCreateDocumentFolder($locationId: ID!, $name: String!) {
          createDocumentFolder(locationId: $locationId, name: $name) { ${FOLDER_FIELDS} }
        }`,
        { locationId, name },
      );
      return data.createDocumentFolder;
    },

    async renameFolder(id, name) {
      const data = await request<{ renameDocumentFolder: DocumentFolder }>(
        `mutation TallyRenameDocumentFolder($id: ID!, $name: String!) { renameDocumentFolder(id: $id, name: $name) { ${FOLDER_FIELDS} } }`,
        { id, name },
      );
      return data.renameDocumentFolder;
    },

    async deleteFolder(id) {
      await request('mutation TallyDeleteDocumentFolder($id: ID!) { deleteDocumentFolder(id: $id) }', { id });
    },
  };
}
