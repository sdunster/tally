/**
 * @generated SignedSource<<05e6bcb3018c75e85a7b5523acbe548e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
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
export type ReservationFormCreateMutation$variables = {
  description?: string | null | undefined;
  endTime: number;
  equipmentIds: ReadonlyArray<string>;
  reservedForParties?: ReadonlyArray<PartyInput> | null | undefined;
  startTime: number;
  unitId: string;
};
export type ReservationFormCreateMutation$data = {
  readonly createEquipmentReservation: {
    readonly id: string;
  };
};
export type ReservationFormCreateMutation = {
  response: ReservationFormCreateMutation$data;
  variables: ReservationFormCreateMutation$variables;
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
  "name": "reservedForParties"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startTime"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v6 = [
  {
    "alias": null,
    "args": [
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
        "name": "locationId",
        "variableName": "unitId"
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
    "concreteType": "EquipmentReservation",
    "kind": "LinkedField",
    "name": "createEquipmentReservation",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "id",
        "storageKey": null
      }
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "ReservationFormCreateMutation",
    "selections": (v6/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v5/*:: as any*/),
      (v2/*:: as any*/),
      (v4/*:: as any*/),
      (v1/*:: as any*/),
      (v3/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "ReservationFormCreateMutation",
    "selections": (v6/*:: as any*/)
  },
  "params": {
    "cacheID": "e79a45176e78aba04ea23c1384f337b9",
    "id": null,
    "metadata": {},
    "name": "ReservationFormCreateMutation",
    "operationKind": "mutation",
    "text": "mutation ReservationFormCreateMutation(\n  $unitId: ID!\n  $equipmentIds: [ID!]!\n  $startTime: Int!\n  $endTime: Int!\n  $reservedForParties: [PartyInput!]\n  $description: String\n) {\n  createEquipmentReservation(locationId: $unitId, equipmentIds: $equipmentIds, startTime: $startTime, endTime: $endTime, reservedForParties: $reservedForParties, description: $description) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "a78cb61cbb1932265b4983e302f178c1";

export default node;
