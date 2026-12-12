/**
 * @generated SignedSource<<fad62288a9510e9493d68e4406610418>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
export type PartyKind = "CONTACT" | "MEMBER" | "TEXT" | "%future added value";
export type ReservationFormQuery$variables = {
  editing: boolean;
  id: string;
  unitId: string;
};
export type ReservationFormQuery$data = {
  readonly equipmentReservation?: {
    readonly description: string;
    readonly endTime: number;
    readonly equipmentIds: ReadonlyArray<string>;
    readonly id: string;
    readonly reservedForParties: ReadonlyArray<{
      readonly id: string | null | undefined;
      readonly kind: PartyKind;
      readonly name: string;
    }>;
    readonly startTime: number;
    readonly version: number;
  } | null | undefined;
  readonly tallyLocation: {
    readonly equipment: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly status: EquipmentStatus;
    }>;
  };
};
export type ReservationFormQuery = {
  response: ReservationFormQuery$data;
  variables: ReservationFormQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "editing"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v3 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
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
  "name": "name",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "concreteType": "Equipment",
  "kind": "LinkedField",
  "name": "equipment",
  "plural": true,
  "selections": [
    (v4/*:: as any*/),
    (v5/*:: as any*/),
    {
      "alias": null,
      "args": null,
      "kind": "ScalarField",
      "name": "status",
      "storageKey": null
    }
  ],
  "storageKey": null
},
v7 = {
  "condition": "editing",
  "kind": "Condition",
  "passingValue": true,
  "selections": [
    {
      "alias": null,
      "args": [
        {
          "kind": "Variable",
          "name": "id",
          "variableName": "id"
        }
      ],
      "concreteType": "EquipmentReservation",
      "kind": "LinkedField",
      "name": "equipmentReservation",
      "plural": false,
      "selections": [
        (v4/*:: as any*/),
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "startTime",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "endTime",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "equipmentIds",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "description",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "version",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "concreteType": "Party",
          "kind": "LinkedField",
          "name": "reservedForParties",
          "plural": true,
          "selections": [
            {
              "alias": null,
              "args": null,
              "kind": "ScalarField",
              "name": "kind",
              "storageKey": null
            },
            (v4/*:: as any*/),
            (v5/*:: as any*/)
          ],
          "storageKey": null
        }
      ],
      "storageKey": null
    }
  ]
};
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "ReservationFormQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v6/*:: as any*/)
        ],
        "storageKey": null
      },
      (v7/*:: as any*/)
    ],
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v2/*:: as any*/),
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "ReservationFormQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v6/*:: as any*/),
          (v4/*:: as any*/)
        ],
        "storageKey": null
      },
      (v7/*:: as any*/)
    ]
  },
  "params": {
    "cacheID": "99c7fe61e3601a52302e6a075795ba61",
    "id": null,
    "metadata": {},
    "name": "ReservationFormQuery",
    "operationKind": "query",
    "text": "query ReservationFormQuery(\n  $unitId: ID!\n  $id: ID!\n  $editing: Boolean!\n) {\n  tallyLocation(id: $unitId) {\n    equipment {\n      id\n      name\n      status\n    }\n    id\n  }\n  equipmentReservation(id: $id) @include(if: $editing) {\n    id\n    startTime\n    endTime\n    equipmentIds\n    description\n    version\n    reservedForParties {\n      kind\n      id\n      name\n    }\n  }\n}\n"
  }
};
})();

(node as any).hash = "84b85e05300a131fc2f07712bf8c1b62";

export default node;
