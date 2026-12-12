/**
 * @generated SignedSource<<e500726045856b547e7a32c56fcc3520>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type ReservationFormConflictsQuery$variables = {
  endTime: number;
  equipmentIds: ReadonlyArray<string>;
  excludeId?: string | null | undefined;
  startTime: number;
  unitId: string;
};
export type ReservationFormConflictsQuery$data = {
  readonly tallyLocation: {
    readonly equipmentReservationConflicts: ReadonlyArray<{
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
export type ReservationFormConflictsQuery = {
  response: ReservationFormConflictsQuery$data;
  variables: ReservationFormConflictsQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "endTime"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "equipmentIds"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "excludeId"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startTime"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v5 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v6 = [
  {
    "kind": "Variable",
    "name": "endTime",
    "variableName": "endTime"
  },
  {
    "kind": "Variable",
    "name": "equipmentIds",
    "variableName": "equipmentIds"
  },
  {
    "kind": "Variable",
    "name": "excludeId",
    "variableName": "excludeId"
  },
  {
    "kind": "Variable",
    "name": "startTime",
    "variableName": "startTime"
  }
],
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v8 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v9 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
},
v10 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "reservedFor",
  "storageKey": null
},
v11 = {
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
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v4/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "ReservationFormConflictsQuery",
    "selections": [
      {
        "alias": null,
        "args": (v5/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v6/*:: as any*/),
            "concreteType": "EquipmentReservation",
            "kind": "LinkedField",
            "name": "equipmentReservationConflicts",
            "plural": true,
            "selections": [
              (v7/*:: as any*/),
              (v8/*:: as any*/),
              (v9/*:: as any*/),
              (v10/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Equipment",
                "kind": "LinkedField",
                "name": "equipment",
                "plural": true,
                "selections": [
                  (v11/*:: as any*/)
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
      (v4/*:: as any*/),
      (v1/*:: as any*/),
      (v3/*:: as any*/),
      (v0/*:: as any*/),
      (v2/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "ReservationFormConflictsQuery",
    "selections": [
      {
        "alias": null,
        "args": (v5/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v6/*:: as any*/),
            "concreteType": "EquipmentReservation",
            "kind": "LinkedField",
            "name": "equipmentReservationConflicts",
            "plural": true,
            "selections": [
              (v7/*:: as any*/),
              (v8/*:: as any*/),
              (v9/*:: as any*/),
              (v10/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Equipment",
                "kind": "LinkedField",
                "name": "equipment",
                "plural": true,
                "selections": [
                  (v11/*:: as any*/),
                  (v7/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v7/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "7a0fdf7475fc680d5b2efd6cf85cd745",
    "id": null,
    "metadata": {},
    "name": "ReservationFormConflictsQuery",
    "operationKind": "query",
    "text": "query ReservationFormConflictsQuery(\n  $unitId: ID!\n  $equipmentIds: [ID!]!\n  $startTime: Int!\n  $endTime: Int!\n  $excludeId: ID\n) {\n  tallyLocation(id: $unitId) {\n    equipmentReservationConflicts(equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime, excludeId: $excludeId) {\n      id\n      startTime\n      endTime\n      reservedFor\n      equipment {\n        name\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "7d8c710461605633c0dcae4ff772226e";

export default node;
