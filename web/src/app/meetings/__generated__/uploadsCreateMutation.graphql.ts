/**
 * @generated SignedSource<<8febfcb38f285bc2e99e6300973c135d>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type CreateAssetUploadInput = {
  byteSize: number;
  cameraMake?: string | null | undefined;
  cameraModel?: string | null | undefined;
  contentType: string;
  filename?: string | null | undefined;
  height?: number | null | undefined;
  locationId: string;
  takenAt?: number | null | undefined;
  width?: number | null | undefined;
};
export type uploadsCreateMutation$variables = {
  input: CreateAssetUploadInput;
};
export type uploadsCreateMutation$data = {
  readonly createAssetUpload: {
    readonly asset: {
      readonly id: string;
    };
    readonly fields: ReadonlyArray<{
      readonly name: string;
      readonly value: string;
    }>;
    readonly uploadUrl: string;
  };
};
export type uploadsCreateMutation = {
  response: uploadsCreateMutation$data;
  variables: uploadsCreateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "input"
  }
],
v1 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "input",
        "variableName": "input"
      }
    ],
    "concreteType": "AssetUpload",
    "kind": "LinkedField",
    "name": "createAssetUpload",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "uploadUrl",
        "storageKey": null
      },
      {
        "alias": null,
        "args": null,
        "concreteType": "UploadField",
        "kind": "LinkedField",
        "name": "fields",
        "plural": true,
        "selections": [
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "name",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "value",
            "storageKey": null
          }
        ],
        "storageKey": null
      },
      {
        "alias": null,
        "args": null,
        "concreteType": "Asset",
        "kind": "LinkedField",
        "name": "asset",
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
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "uploadsCreateMutation",
    "selections": (v1/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "uploadsCreateMutation",
    "selections": (v1/*:: as any*/)
  },
  "params": {
    "cacheID": "a17c96c5db71051f4f5b83f1e5ebb9a3",
    "id": null,
    "metadata": {},
    "name": "uploadsCreateMutation",
    "operationKind": "mutation",
    "text": "mutation uploadsCreateMutation(\n  $input: CreateAssetUploadInput!\n) {\n  createAssetUpload(input: $input) {\n    uploadUrl\n    fields {\n      name\n      value\n    }\n    asset {\n      id\n    }\n  }\n}\n"
  }
};
})();

(node as any).hash = "ed91a49c9d89bd396bd6c749ad4fd506";

export default node;
