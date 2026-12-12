/**
 * @generated SignedSource<<00b8acb997150558dd61675c26dacf4f>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type AttachDialogReservationsQuery$variables = {
  from: number;
  unitId: string;
};
export type AttachDialogReservationsQuery$data = {
  readonly tallyLocation: {
    readonly equipmentReservations: ReadonlyArray<{
      readonly endTime: number;
      readonly equipment: ReadonlyArray<{
        readonly name: string;
      }>;
      readonly id: string;
      readonly reservedFor: string;
      readonly startTime: number;
    }>;
  };
};
export type AttachDialogReservationsQuery = {
  response: AttachDialogReservationsQuery$data;
  variables: AttachDialogReservationsQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "from"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v2 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v3 = [
  {
    "kind": "Variable",
    "name": "endingAfter",
    "variableName": "from"
  }
],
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
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
},
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "reservedFor",
  "storageKey": null
},
v8 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "AttachDialogReservationsQuery",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v3/*:: as any*/),
            "concreteType": "EquipmentReservation",
            "kind": "LinkedField",
            "name": "equipmentReservations",
            "plural": true,
            "selections": [
              (v4/*:: as any*/),
              (v5/*:: as any*/),
              (v6/*:: as any*/),
              (v7/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Equipment",
                "kind": "LinkedField",
                "name": "equipment",
                "plural": true,
                "selections": [
                  (v8/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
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
    "argumentDefinitions": [
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "AttachDialogReservationsQuery",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v3/*:: as any*/),
            "concreteType": "EquipmentReservation",
            "kind": "LinkedField",
            "name": "equipmentReservations",
            "plural": true,
            "selections": [
              (v4/*:: as any*/),
              (v5/*:: as any*/),
              (v6/*:: as any*/),
              (v7/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Equipment",
                "kind": "LinkedField",
                "name": "equipment",
                "plural": true,
                "selections": [
                  (v8/*:: as any*/),
                  (v4/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v4/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "6534f57a4cf7d833663bd464f0fe9356",
    "id": null,
    "metadata": {},
    "name": "AttachDialogReservationsQuery",
    "operationKind": "query",
    "text": "query AttachDialogReservationsQuery(\n  $unitId: ID!\n  $from: Int!\n) {\n  tallyLocation(id: $unitId) {\n    equipmentReservations(endingAfter: $from) {\n      id\n      startTime\n      endTime\n      reservedFor\n      equipment {\n        name\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "e1041d6a6a1b02e0b1042c2774c2524e";

export default node;
