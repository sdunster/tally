/**
 * @generated SignedSource<<0c97b0ac0d72a081431612bf42146283>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
export type AddPanelEquipmentQuery$variables = {
  unitId: string;
};
export type AddPanelEquipmentQuery$data = {
  readonly tallyLocation: {
    readonly equipment: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly status: EquipmentStatus;
    }>;
  };
};
export type AddPanelEquipmentQuery = {
  response: AddPanelEquipmentQuery$data;
  variables: AddPanelEquipmentQuery$variables;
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
    "name": "AddPanelEquipmentQuery",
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
    "name": "AddPanelEquipmentQuery",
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
    "cacheID": "c82e3ae2d599b0d04fe8591930bc3713",
    "id": null,
    "metadata": {},
    "name": "AddPanelEquipmentQuery",
    "operationKind": "query",
    "text": "query AddPanelEquipmentQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    equipment {\n      id\n      name\n      status\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "5c2d1164bf527b9c6faea11e13c3c74e";

export default node;
