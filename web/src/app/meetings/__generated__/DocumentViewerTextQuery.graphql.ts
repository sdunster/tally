/**
 * @generated SignedSource<<8a120fe924e1810b67a2e12a14dc9600>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type DocumentViewerTextQuery$variables = {
  id: string;
};
export type DocumentViewerTextQuery$data = {
  readonly document: {
    readonly content: string;
  } | null | undefined;
};
export type DocumentViewerTextQuery = {
  response: DocumentViewerTextQuery$data;
  variables: DocumentViewerTextQuery$variables;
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
    "name": "DocumentViewerTextQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Document",
        "kind": "LinkedField",
        "name": "document",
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
    "name": "DocumentViewerTextQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Document",
        "kind": "LinkedField",
        "name": "document",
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
    "cacheID": "db075376de8c2d4c9433b13edaf8b90a",
    "id": null,
    "metadata": {},
    "name": "DocumentViewerTextQuery",
    "operationKind": "query",
    "text": "query DocumentViewerTextQuery(\n  $id: ID!\n) {\n  document(id: $id) {\n    content\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "bc48c78dc4c0f2f102d5bc5b5d75aa6d";

export default node;
