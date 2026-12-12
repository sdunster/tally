/**
 * @generated SignedSource<<bc00688ead94f56b0bc71866ecda4e4f>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type uploadsDocumentMutation$variables = {
  assetId: string;
  unitId: string;
};
export type uploadsDocumentMutation$data = {
  readonly createDocument: {
    readonly id: string;
    readonly title: string;
  };
};
export type uploadsDocumentMutation = {
  response: uploadsDocumentMutation$data;
  variables: uploadsDocumentMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "assetId"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v2 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "assetId",
        "variableName": "assetId"
      },
      {
        "kind": "Variable",
        "name": "locationId",
        "variableName": "unitId"
      }
    ],
    "concreteType": "Document",
    "kind": "LinkedField",
    "name": "createDocument",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "id",
        "storageKey": null
      },
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "title",
        "storageKey": null
      }
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "uploadsDocumentMutation",
    "selections": (v2/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "uploadsDocumentMutation",
    "selections": (v2/*:: as any*/)
  },
  "params": {
    "cacheID": "1b2fd063c414132f1eca35d89151d792",
    "id": null,
    "metadata": {},
    "name": "uploadsDocumentMutation",
    "operationKind": "mutation",
    "text": "mutation uploadsDocumentMutation(\n  $unitId: ID!\n  $assetId: ID!\n) {\n  createDocument(locationId: $unitId, assetId: $assetId) {\n    id\n    title\n  }\n}\n"
  }
};
})();

(node as any).hash = "464bab1b1c1b614213d204f532fd801a";

export default node;
