/**
 * @generated SignedSource<<97a7779c08383c401fb4c1c97b531679>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
export type AttachDialogEquipmentQuery$variables = {
  unitId: string;
};
export type AttachDialogEquipmentQuery$data = {
  readonly tallyLocation: {
    readonly equipment: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly status: EquipmentStatus;
    }>;
  };
};
export type AttachDialogEquipmentQuery = {
  response: AttachDialogEquipmentQuery$data;
  variables: AttachDialogEquipmentQuery$variables;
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
  "concreteType": "Equipment",
  "kind": "LinkedField",
  "name": "equipment",
  "plural": true,
  "selections": [
    (v2/*:: as any*/),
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
      "name": "status",
      "storageKey": null
    }
  ],
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "AttachDialogEquipmentQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v3/*:: as any*/)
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
    "name": "AttachDialogEquipmentQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v3/*:: as any*/),
          (v2/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "e888b41b02f1ebc5c132787e13960d92",
    "id": null,
    "metadata": {},
    "name": "AttachDialogEquipmentQuery",
    "operationKind": "query",
    "text": "query AttachDialogEquipmentQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    equipment {\n      id\n      name\n      status\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "c0e2456b8fce019427b115814e03fa6b";

export default node;
