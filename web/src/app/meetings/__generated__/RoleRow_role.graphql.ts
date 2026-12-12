/**
 * @generated SignedSource<<a500b1a76fb69791e1bf062bd0de000d>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type PartyKind = "CONTACT" | "MEMBER" | "TEXT" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type RoleRow_role$data = {
  readonly id: string;
  readonly name: string;
  readonly primaryParty: {
    readonly id: string | null | undefined;
    readonly kind: PartyKind;
    readonly name: string;
  } | null | undefined;
  readonly secondaryParties: ReadonlyArray<{
    readonly id: string | null | undefined;
    readonly kind: PartyKind;
    readonly name: string;
  }>;
  readonly version: number;
  readonly " $fragmentType": "RoleRow_role";
};
export type RoleRow_role$key = {
  readonly " $data"?: RoleRow_role$data;
  readonly " $fragmentSpreads": FragmentRefs<"RoleRow_role">;
};

const node: ReaderFragment = (function(){
var v0 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v1 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v2 = [
  {
    "alias": null,
    "args": null,
    "kind": "ScalarField",
    "name": "kind",
    "storageKey": null
  },
  (v0/*:: as any*/),
  (v1/*:: as any*/)
];
return {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "RoleRow_role",
  "selections": [
    (v0/*:: as any*/),
    (v1/*:: as any*/),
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
      "name": "primaryParty",
      "plural": false,
      "selections": (v2/*:: as any*/),
      "storageKey": null
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "Party",
      "kind": "LinkedField",
      "name": "secondaryParties",
      "plural": true,
      "selections": (v2/*:: as any*/),
      "storageKey": null
    }
  ],
  "type": "OnCallRole",
  "abstractKey": null
};
})();

(node as any).hash = "24b2507bdfafb0e467911e7a0712a690";

export default node;
