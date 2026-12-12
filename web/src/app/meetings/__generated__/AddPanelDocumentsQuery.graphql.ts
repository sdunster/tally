/**
 * @generated SignedSource<<4a8034cb949e597633cf66e226e776f1>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type DocumentKind = "NOTE" | "PDF" | "%future added value";
export type AddPanelDocumentsQuery$variables = {
  unitId: string;
};
export type AddPanelDocumentsQuery$data = {
  readonly documents: ReadonlyArray<{
    readonly id: string;
    readonly kind: DocumentKind;
    readonly title: string;
  }>;
  readonly notesRetired: boolean;
  readonly tallyLocation: {
    readonly notes: ReadonlyArray<{
      readonly id: string;
      readonly title: string;
    }>;
  };
};
export type AddPanelDocumentsQuery = {
  response: AddPanelDocumentsQuery$data;
  variables: AddPanelDocumentsQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "unitId"
  }
],
v1 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "notesRetired",
  "storageKey": null
},
v2 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "title",
  "storageKey": null
},
v4 = {
  "alias": null,
  "args": [
    {
      "kind": "Variable",
      "name": "locationId",
      "variableName": "unitId"
    }
  ],
  "concreteType": "Document",
  "kind": "LinkedField",
  "name": "documents",
  "plural": true,
  "selections": [
    (v2/*:: as any*/),
    (v3/*:: as any*/),
    {
      "alias": null,
      "args": null,
      "kind": "ScalarField",
      "name": "kind",
      "storageKey": null
    }
  ],
  "storageKey": null
},
v5 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v6 = {
  "alias": null,
  "args": null,
  "concreteType": "Note",
  "kind": "LinkedField",
  "name": "notes",
  "plural": true,
  "selections": [
    (v2/*:: as any*/),
    (v3/*:: as any*/)
  ],
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "AddPanelDocumentsQuery",
    "selections": [
      (v1/*:: as any*/),
      (v4/*:: as any*/),
      {
        "alias": null,
        "args": (v5/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v6/*:: as any*/)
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
    "name": "AddPanelDocumentsQuery",
    "selections": [
      (v1/*:: as any*/),
      (v4/*:: as any*/),
      {
        "alias": null,
        "args": (v5/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v6/*:: as any*/),
          (v2/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "2440a60abf7a1733d0d984c307ae5b92",
    "id": null,
    "metadata": {},
    "name": "AddPanelDocumentsQuery",
    "operationKind": "query",
    "text": "query AddPanelDocumentsQuery(\n  $unitId: ID!\n) {\n  notesRetired\n  documents(locationId: $unitId) {\n    id\n    title\n    kind\n  }\n  tallyLocation(id: $unitId) {\n    notes {\n      id\n      title\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "0e7f2a48df956d93c27e17973f1a5bbb";

export default node;
