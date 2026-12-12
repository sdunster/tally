/**
 * @generated SignedSource<<1933328141904463a3a6f2a4f3687e7e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type DocumentViewerNoteQuery$variables = {
  id: string;
};
export type DocumentViewerNoteQuery$data = {
  readonly note: {
    readonly content: string;
  } | null | undefined;
};
export type DocumentViewerNoteQuery = {
  response: DocumentViewerNoteQuery$data;
  variables: DocumentViewerNoteQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "id"
  }
],
v1 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  }
],
v2 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "content",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "DocumentViewerNoteQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Note",
        "kind": "LinkedField",
        "name": "note",
        "plural": false,
        "selections": [
          (v2/*:: as any*/)
        ],
        "storageKey": null
      }
    ],
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "DocumentViewerNoteQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Note",
        "kind": "LinkedField",
        "name": "note",
        "plural": false,
        "selections": [
          (v2/*:: as any*/),
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "id",
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "129bf3ab4081fcd31fd76961c90ff512",
    "id": null,
    "metadata": {},
    "name": "DocumentViewerNoteQuery",
    "operationKind": "query",
    "text": "query DocumentViewerNoteQuery(\n  $id: ID!\n) {\n  note(id: $id) {\n    content\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "2b94bc78758a66330c21e55847a842ec";

export default node;
