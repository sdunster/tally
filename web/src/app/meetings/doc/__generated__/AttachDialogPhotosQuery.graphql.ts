/**
 * @generated SignedSource<<d425189183ea9fddbdc0e4595be56422>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type AttachDialogPhotosQuery$variables = {
  unitId: string;
};
export type AttachDialogPhotosQuery$data = {
  readonly tallyLocation: {
    readonly photos: {
      readonly nodes: ReadonlyArray<{
        readonly asset: {
          readonly id: string;
          readonly thumbUrl: string | null | undefined;
        };
      }>;
    };
  };
};
export type AttachDialogPhotosQuery = {
  response: AttachDialogPhotosQuery$data;
  variables: AttachDialogPhotosQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "unitId"
  }
],
v1 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v2 = [
  {
    "kind": "Literal",
    "name": "first",
    "value": 60
  }
],
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v4 = {
  "alias": null,
  "args": null,
  "concreteType": "Asset",
  "kind": "LinkedField",
  "name": "asset",
  "plural": false,
  "selections": [
    (v3/*:: as any*/),
    {
      "alias": "thumbUrl",
      "args": [
        {
          "kind": "Literal",
          "name": "variant",
          "value": "THUMB"
        }
      ],
      "kind": "ScalarField",
      "name": "url",
      "storageKey": "url(variant:\"THUMB\")"
    }
  ],
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "AttachDialogPhotosQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v2/*:: as any*/),
            "concreteType": "PhotoConnection",
            "kind": "LinkedField",
            "name": "photos",
            "plural": false,
            "selections": [
              {
                "alias": null,
                "args": null,
                "concreteType": "Photo",
                "kind": "LinkedField",
                "name": "nodes",
                "plural": true,
                "selections": [
                  (v4/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": "photos(first:60)"
          }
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
    "name": "AttachDialogPhotosQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v2/*:: as any*/),
            "concreteType": "PhotoConnection",
            "kind": "LinkedField",
            "name": "photos",
            "plural": false,
            "selections": [
              {
                "alias": null,
                "args": null,
                "concreteType": "Photo",
                "kind": "LinkedField",
                "name": "nodes",
                "plural": true,
                "selections": [
                  (v4/*:: as any*/),
                  (v3/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": "photos(first:60)"
          },
          (v3/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "b4fcc08941f4dc3d95bde5cdeef1adf9",
    "id": null,
    "metadata": {},
    "name": "AttachDialogPhotosQuery",
    "operationKind": "query",
    "text": "query AttachDialogPhotosQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    photos(first: 60) {\n      nodes {\n        asset {\n          id\n          thumbUrl: url(variant: THUMB)\n        }\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "5d47a353558b9c5829bf4abfd163e13e";

export default node;
