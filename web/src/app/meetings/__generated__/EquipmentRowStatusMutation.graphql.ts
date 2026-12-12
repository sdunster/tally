/**
 * @generated SignedSource<<cfb8d4f36ad85748ab497a601aa6d685>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
export type EquipmentRowStatusMutation$variables = {
  comment: string;
  id: string;
  status: EquipmentStatus;
};
export type EquipmentRowStatusMutation$data = {
  readonly changeEquipmentStatus: {
    readonly " $fragmentSpreads": FragmentRefs<"EquipmentRow_equipment">;
  };
};
export type EquipmentRowStatusMutation = {
  response: EquipmentRowStatusMutation$data;
  variables: EquipmentRowStatusMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "comment"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "status"
},
v3 = [
  {
    "kind": "Variable",
    "name": "comment",
    "variableName": "comment"
  },
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  },
  {
    "kind": "Variable",
    "name": "status",
    "variableName": "status"
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "EquipmentRowStatusMutation",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "Equipment",
        "kind": "LinkedField",
        "name": "changeEquipmentStatus",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "EquipmentRow_equipment"
          }
        ],
        "storageKey": null
      }
    ],
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "EquipmentRowStatusMutation",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "Equipment",
        "kind": "LinkedField",
        "name": "changeEquipmentStatus",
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
      }
    ]
  },
  "params": {
    "cacheID": "9f7623fa7e47b5b8e12a3f3a5820bd2d",
    "id": null,
    "metadata": {},
    "name": "EquipmentRowStatusMutation",
    "operationKind": "mutation",
    "text": "mutation EquipmentRowStatusMutation(\n  $id: ID!\n  $status: EquipmentStatus!\n  $comment: String!\n) {\n  changeEquipmentStatus(id: $id, status: $status, comment: $comment) {\n    ...EquipmentRow_equipment\n    id\n  }\n}\n\nfragment EquipmentRow_equipment on Equipment {\n  id\n  name\n  status\n}\n"
  }
};
})();

(node as any).hash = "29a6e2c7379919640d8b915dd63f9588";

export default node;
