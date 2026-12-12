/**
 * @generated SignedSource<<69d0e58db169dcfc1785da713deb87c7>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type ReservationRow_reservation$data = {
  readonly endTime: number;
  readonly equipment: ReadonlyArray<{
    readonly name: string;
  }>;
  readonly id: string;
  readonly reservedFor: string;
  readonly startTime: number;
  readonly " $fragmentType": "ReservationRow_reservation";
};
export type ReservationRow_reservation$key = {
  readonly " $data"?: ReservationRow_reservation$data;
  readonly " $fragmentSpreads": FragmentRefs<"ReservationRow_reservation">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "ReservationRow_reservation",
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
        }
      ],
      "storageKey": null
    }
  ],
  "type": "EquipmentReservation",
  "abstractKey": null
};

(node as any).hash = "c9577dac144a535e73311a5f34d014e3";

export default node;
