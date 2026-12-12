/**
 * @generated SignedSource<<2b88eeee3be5ab945405454463594551>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type PhotoViewerStreamQuery$variables = {
  unitId: string;
};
export type PhotoViewerStreamQuery$data = {
  readonly tallyLocation: {
    readonly photos: {
      readonly nodes: ReadonlyArray<{
        readonly asset: {
          readonly fullUrl: string | null | undefined;
          readonly id: string;
          readonly thumbUrl: string | null | undefined;
        };
        readonly sortTime: number;
      }>;
    };
  };
};
export type PhotoViewerStreamQuery = {
  response: PhotoViewerStreamQuery$data;
  variables: PhotoViewerStreamQuery$variables;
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
    "value": 200
  }
],
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "sortTime",
  "storageKey": null
},
v4 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v5 = {
  "alias": null,
  "args": null,
  "concreteType": "Asset",
  "kind": "LinkedField",
  "name": "asset",
  "plural": false,
  "selections": [
    (v4/*:: as any*/),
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
    },
    {
      "alias": "fullUrl",
      "args": [
        {
          "kind": "Literal",
          "name": "variant",
          "value": "FULL"
        }
      ],
      "kind": "ScalarField",
      "name": "url",
      "storageKey": "url(variant:\"FULL\")"
    }
  ],
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "PhotoViewerStreamQuery",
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
                  (v3/*:: as any*/),
                  (v5/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": "photos(first:200)"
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
    "name": "PhotoViewerStreamQuery",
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
                  (v3/*:: as any*/),
                  (v5/*:: as any*/),
                  (v4/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": "photos(first:200)"
          },
          (v4/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "40dff331b21361bbdcd92f49f9a72962",
    "id": null,
    "metadata": {},
    "name": "PhotoViewerStreamQuery",
    "operationKind": "query",
    "text": "query PhotoViewerStreamQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    photos(first: 200) {\n      nodes {\n        sortTime\n        asset {\n          id\n          thumbUrl: url(variant: THUMB)\n          fullUrl: url(variant: FULL)\n        }\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "09de71cc1b47603fa0fa540396658807";

export default node;
