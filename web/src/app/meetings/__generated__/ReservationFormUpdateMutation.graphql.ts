/**
 * @generated SignedSource<<81d927be51134181fa7c712ad55e57d2>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type PartyInput = {
  contactId?: never;
  personId: string;
  text?: never;
} | {
  contactId: string;
  personId?: never;
  text?: never;
} | {
  contactId?: never;
  personId?: never;
  text: string;
};
export type ReservationFormUpdateMutation$variables = {
  description?: string | null | undefined;
  endTime?: number | null | undefined;
  equipmentIds?: ReadonlyArray<string> | null | undefined;
  expectedVersion: number;
  id: string;
  reservedForParties?: ReadonlyArray<PartyInput> | null | undefined;
  startTime?: number | null | undefined;
};
export type ReservationFormUpdateMutation$data = {
  readonly updateEquipmentReservation: {
    readonly " $fragmentSpreads": FragmentRefs<"ReservationRow_reservation">;
  };
};
export type ReservationFormUpdateMutation = {
  response: ReservationFormUpdateMutation$data;
  variables: ReservationFormUpdateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "description"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "endTime"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "equipmentIds"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "expectedVersion"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "reservedForParties"
},
v6 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startTime"
},
v7 = [
  {
    "kind": "Variable",
    "name": "description",
    "variableName": "description"
  },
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
    "name": "expectedVersion",
    "variableName": "expectedVersion"
  },
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  },
  {
    "kind": "Variable",
    "name": "reservedForParties",
    "variableName": "reservedForParties"
  },
  {
    "kind": "Variable",
    "name": "startTime",
    "variableName": "startTime"
  }
],
v8 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/),
      (v6/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "ReservationFormUpdateMutation",
    "selections": [
      {
        "alias": null,
        "args": (v7/*:: as any*/),
        "concreteType": "EquipmentReservation",
        "kind": "LinkedField",
        "name": "updateEquipmentReservation",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "ReservationRow_reservation"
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
      (v4/*:: as any*/),
      (v3/*:: as any*/),
      (v2/*:: as any*/),
      (v6/*:: as any*/),
      (v1/*:: as any*/),
      (v5/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "ReservationFormUpdateMutation",
    "selections": [
      {
        "alias": null,
        "args": (v7/*:: as any*/),
        "concreteType": "EquipmentReservation",
        "kind": "LinkedField",
        "name": "updateEquipmentReservation",
        "plural": false,
        "selections": [
          (v8/*:: as any*/),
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
            "name": "reservedFor",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "concreteType": "Equipment",
            "kind": "LinkedField",
            "name": "equipment",
            "plural": true,
            "selections": [
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "name",
                "storageKey": null
              },
              (v8/*:: as any*/)
            ],
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "163dc2e200f3bf5b7a3b51599eab6250",
    "id": null,
    "metadata": {},
    "name": "ReservationFormUpdateMutation",
    "operationKind": "mutation",
    "text": "mutation ReservationFormUpdateMutation(\n  $id: ID!\n  $expectedVersion: Int!\n  $equipmentIds: [ID!]\n  $startTime: Int\n  $endTime: Int\n  $reservedForParties: [PartyInput!]\n  $description: String\n) {\n  updateEquipmentReservation(id: $id, expectedVersion: $expectedVersion, equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime, reservedForParties: $reservedForParties, description: $description) {\n    ...ReservationRow_reservation\n    id\n  }\n}\n\nfragment ReservationRow_reservation on EquipmentReservation {\n  id\n  startTime\n  endTime\n  reservedFor\n  equipment {\n    name\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "dcae636003f7b76b29018d80c04f9b59";

export default node;
