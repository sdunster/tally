/**
 * @generated SignedSource<<c43efa343eacf7a23cc5b5e9447ddddc>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type EquipmentRow_equipment$data = {
  readonly id: string;
  readonly name: string;
  readonly status: EquipmentStatus;
  readonly " $fragmentType": "EquipmentRow_equipment";
};
export type EquipmentRow_equipment$key = {
  readonly " $data"?: EquipmentRow_equipment$data;
  readonly " $fragmentSpreads": FragmentRefs<"EquipmentRow_equipment">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "EquipmentRow_equipment",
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
  "type": "Equipment",
  "abstractKey": null
};

(node as any).hash = "518df15bcfc48feb98f22a3b9141342b";

export default node;
