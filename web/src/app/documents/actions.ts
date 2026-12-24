/**
 * Changes to a unit's documents and folders. Each updates the lists already in the
 * store itself, as the API reads them from an index that can lag a write by a moment.
 */
import { fetchQuery, graphql } from "react-relay";
import type {
  Environment,
  FetchPolicy,
  GraphQLTaggedNode,
  MutationParameters,
  RecordProxy,
  RecordSourceProxy,
  SelectorStoreUpdater,
} from "relay-runtime";

import { mutate } from "../../lib/mutate";
import { isConflict } from "../../lib/relayErrors";
import { uploadAsset } from "../assetUpload";
import type { actionsCreateFolderMutation } from "./__generated__/actionsCreateFolderMutation.graphql";
import type { actionsCreateMutation } from "./__generated__/actionsCreateMutation.graphql";
import type { actionsDeleteFolderMutation } from "./__generated__/actionsDeleteFolderMutation.graphql";
import type { actionsDeleteMutation } from "./__generated__/actionsDeleteMutation.graphql";
import type { actionsLatestQuery } from "./__generated__/actionsLatestQuery.graphql";
import type { actionsRenameFolderMutation } from "./__generated__/actionsRenameFolderMutation.graphql";
import type { actionsReplaceFileMutation } from "./__generated__/actionsReplaceFileMutation.graphql";
import type { actionsRestoreMutation } from "./__generated__/actionsRestoreMutation.graphql";
import type { actionsUpdateMutation } from "./__generated__/actionsUpdateMutation.graphql";
import { checkPdf } from "./files";

/** What the editor changes. */
export interface Fields {
  title: string;
  content: string;
  folderId: string | null;
}

/** Those fields as the API last had them, and the version they were at. */
export interface Saved extends Fields {
  version: number;
}

export type SaveResult =
  | { type: "saved" }
  /** Someone else changed the same fields: what they have now. */
  | { type: "conflict"; latest: Saved };

export const sameFields = (a: Fields, b: Fields) =>
  a.title === b.title && a.content === b.content && a.folderId === b.folderId;

const SETTLE_MS = 2_500;
let lastWrite = -Infinity;

/** How a page should read: from the store just after a change, or it could go back. */
export function readPolicy(): FetchPolicy {
  return Date.now() - lastWrite < SETTLE_MS
    ? "store-or-network"
    : "store-and-network";
}

type ListField = "documents" | "deletedDocuments" | "documentFolders";

/** Change one of the unit's lists in the store, if it has been read. */
function changeList(
  store: RecordSourceProxy,
  unitId: string,
  field: ListField,
  change: (rows: RecordProxy[]) => RecordProxy[],
) {
  const root = store.getRoot();
  const args = { locationId: unitId };
  const rows = root.getLinkedRecords(field, args);
  if (rows)
    root.setLinkedRecords(change(rows.filter((r) => r != null)), field, args);
}

const without = (id: string) => (rows: RecordProxy[]) =>
  rows.filter((r) => r.getDataID() !== id);
const withFirst = (row: RecordProxy) => (rows: RecordProxy[]) => [
  row,
  ...without(row.getDataID())(rows),
];

export class DocumentActions {
  readonly environment: Environment;
  readonly unitId: string;

  constructor(environment: Environment, unitId: string) {
    this.environment = environment;
    this.unitId = unitId;
  }

  async mutate<T extends MutationParameters>(
    mutation: GraphQLTaggedNode,
    variables: T["variables"],
    updater?: SelectorStoreUpdater<T["response"]>,
  ): Promise<T["response"]> {
    try {
      return await mutate<T>(this.environment, mutation, variables, {
        updater,
      });
    } finally {
      lastWrite = Date.now();
    }
  }

  async createNote(fields: Fields): Promise<string> {
    return this.create({ ...fields, assetId: null });
  }

  /** Upload a PDF as a new document, titled after its file. */
  async addPdf(file: File, folderId: string | null): Promise<string> {
    const pdf = await checkPdf(file);
    const assetId = await uploadAsset(this.environment, this.unitId, {
      blob: pdf,
      filename: pdf.name,
    });
    return this.create({ title: null, content: null, folderId, assetId });
  }

  private async create(input: {
    title: string | null;
    content: string | null;
    folderId: string | null;
    assetId: string | null;
  }): Promise<string> {
    const { createDocument } = await this.mutate<actionsCreateMutation>(
      graphql`
        mutation actionsCreateMutation(
          $unitId: ID!
          $title: String
          $content: String
          $folderId: ID
          $assetId: ID
        ) {
          createDocument(
            locationId: $unitId
            title: $title
            content: $content
            folderId: $folderId
            assetId: $assetId
          ) {
            id
            ...DocumentPage_document
            ...DocumentRow_document
          }
        }
      `,
      { unitId: this.unitId, ...input },
      (store) => {
        const row = store.getRootField("createDocument");
        if (row) changeList(store, this.unitId, "documents", withFirst(row));
      },
    );
    return createDocument.id;
  }

  /**
   * Save an edit made to `base`. A change since to something else, such as the file,
   * doesn't stop it, but one to the same fields does.
   */
  async save(id: string, base: Saved, fields: Fields): Promise<SaveResult> {
    try {
      await this.update(id, base.version, fields);
      return { type: "saved" };
    } catch (error) {
      if (!isConflict(error)) throw error;
    }
    const latest = await this.latest(id);
    if (!latest) throw new Error("This document has been deleted.");
    if (!sameFields(latest, base)) return { type: "conflict", latest };
    await this.update(id, latest.version, fields);
    return { type: "saved" };
  }

  private async update(id: string, expectedVersion: number, fields: Fields) {
    await this.mutate<actionsUpdateMutation>(
      graphql`
        mutation actionsUpdateMutation(
          $id: ID!
          $expectedVersion: Int!
          $title: String!
          $content: String!
          $folderId: ID
        ) {
          updateDocument(
            id: $id
            expectedVersion: $expectedVersion
            title: $title
            content: $content
            folderId: $folderId
          ) {
            id
            ...DocumentPage_document
            ...DocumentRow_document
          }
        }
      `,
      { id, expectedVersion, ...fields },
    );
  }

  private async latest(id: string): Promise<Saved | null> {
    const data = await fetchQuery<actionsLatestQuery>(
      this.environment,
      graphql`
        query actionsLatestQuery($id: ID!) @throwOnFieldError {
          document(id: $id) {
            title
            content
            version
            folder {
              id
            }
          }
        }
      `,
      { id },
      { fetchPolicy: "network-only" },
    ).toPromise();
    if (!data?.document) return null;
    const { title, content, version, folder } = data.document;
    return { title, content, version, folderId: folder?.id ?? null };
  }

  async replaceFile(id: string, expectedVersion: number, file: File) {
    const pdf = await checkPdf(file);
    const assetId = await uploadAsset(this.environment, this.unitId, {
      blob: pdf,
      filename: pdf.name,
    });
    await this.mutate<actionsReplaceFileMutation>(
      graphql`
        mutation actionsReplaceFileMutation(
          $id: ID!
          $expectedVersion: Int!
          $assetId: ID!
        ) {
          replaceDocumentFile(
            id: $id
            expectedVersion: $expectedVersion
            assetId: $assetId
          ) {
            id
            ...DocumentPage_document
            ...DocumentRow_document
          }
        }
      `,
      { id, expectedVersion, assetId },
    );
  }

  async remove(id: string) {
    await this.mutate<actionsDeleteMutation>(
      graphql`
        mutation actionsDeleteMutation($id: ID!) {
          deleteDocument(id: $id) {
            id
            ...DeletedDocumentsPage_document
          }
        }
      `,
      { id },
      (store) => {
        const row = store.getRootField("deleteDocument");
        if (!row) return;
        changeList(store, this.unitId, "documents", without(id));
        changeList(store, this.unitId, "deletedDocuments", withFirst(row));
      },
    );
  }

  async restore(id: string) {
    await this.mutate<actionsRestoreMutation>(
      graphql`
        mutation actionsRestoreMutation($id: ID!) {
          restoreDocument(id: $id) {
            id
            ...DocumentPage_document
            ...DocumentRow_document
          }
        }
      `,
      { id },
      (store) => {
        const row = store.getRootField("restoreDocument");
        if (!row) return;
        changeList(store, this.unitId, "deletedDocuments", without(id));
        changeList(store, this.unitId, "documents", withFirst(row));
      },
    );
  }

  async createFolder(name: string) {
    await this.mutate<actionsCreateFolderMutation>(
      graphql`
        mutation actionsCreateFolderMutation($unitId: ID!, $name: String!) {
          createDocumentFolder(locationId: $unitId, name: $name) {
            id
            name
          }
        }
      `,
      { unitId: this.unitId, name },
      (store) => {
        const row = store.getRootField("createDocumentFolder");
        if (row)
          changeList(store, this.unitId, "documentFolders", withFirst(row));
      },
    );
  }

  async renameFolder(id: string, name: string) {
    await this.mutate<actionsRenameFolderMutation>(
      graphql`
        mutation actionsRenameFolderMutation($id: ID!, $name: String!) {
          renameDocumentFolder(id: $id, name: $name) {
            id
            name
          }
        }
      `,
      { id, name },
    );
  }

  async deleteFolder(id: string) {
    await this.mutate<actionsDeleteFolderMutation>(
      graphql`
        mutation actionsDeleteFolderMutation($id: ID!) {
          deleteDocumentFolder(id: $id)
        }
      `,
      { id },
      (store) => {
        changeList(store, this.unitId, "documentFolders", without(id));
        // What was in it stays, unfiled.
        changeList(store, this.unitId, "documents", (rows) => {
          for (const row of rows)
            if (row.getLinkedRecord("folder")?.getDataID() === id)
              row.setValue(null, "folder");
          return rows;
        });
      },
    );
  }
}
