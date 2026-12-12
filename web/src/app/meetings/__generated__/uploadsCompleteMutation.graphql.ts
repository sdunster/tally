/**
 * @generated SignedSource<<477efa5123b85fc7d21b3b94c0d583cf>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type uploadsCompleteMutation$variables = {
  id: string;
};
export type uploadsCompleteMutation$data = {
  readonly completeAssetUpload: {
    readonly id: string;
  };
};
export type uploadsCompleteMutation = {
  response: uploadsCompleteMutation$data;
  variables: uploadsCompleteMutation$variables;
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
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "id",
        "variableName": "id"
      }
    ],
    "concreteType": "Asset",
    "kind": "LinkedField",
    "name": "completeAssetUpload",
    "plural": false,
    "selections": [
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
];
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "uploadsCompleteMutation",
    "selections": (v1/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "uploadsCompleteMutation",
    "selections": (v1/*:: as any*/)
  },
  "params": {
    "cacheID": "ca7ba3cb69aadaaa968133667701e125",
    "id": null,
    "metadata": {},
    "name": "uploadsCompleteMutation",
    "operationKind": "mutation",
    "text": "mutation uploadsCompleteMutation(\n  $id: ID!\n) {\n  completeAssetUpload(id: $id) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "052d81eaafbaf48f2bcde980470f0957";

export default node;
