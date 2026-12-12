/**
 * @generated SignedSource<<ec3f96b5dffb9be7126c69a6e6e5c908>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type AgendaRail_item$data = ReadonlyArray<{
  readonly equipment: ReadonlyArray<{
    readonly name: string;
  }>;
  readonly id: string;
  readonly onCallRoles: ReadonlyArray<{
    readonly name: string;
  }>;
  readonly presenterParty: {
    readonly name: string;
  } | null | undefined;
  readonly tasks: ReadonlyArray<{
    readonly title: string;
  }>;
  readonly text: string;
  readonly " $fragmentType": "AgendaRail_item";
}>;
export type AgendaRail_item$key = ReadonlyArray<{
  readonly " $data"?: AgendaRail_item$data;
  readonly " $fragmentSpreads": FragmentRefs<"AgendaRail_item">;
}>;

const node: ReaderFragment = (function(){
var v0 = [
  {
    "alias": null,
    "args": null,
    "kind": "ScalarField",
    "name": "name",
    "storageKey": null
  }
];
return {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": {
    "plural": true
  },
  "name": "AgendaRail_item",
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
      "name": "text",
      "storageKey": null
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "Party",
      "kind": "LinkedField",
      "name": "presenterParty",
      "plural": false,
      "selections": (v0/*:: as any*/),
      "storageKey": null
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "Task",
      "kind": "LinkedField",
      "name": "tasks",
      "plural": true,
      "selections": [
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "title",
          "storageKey": null
        }
      ],
      "storageKey": null
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "Equipment",
      "kind": "LinkedField",
      "name": "equipment",
      "plural": true,
      "selections": (v0/*:: as any*/),
      "storageKey": null
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "OnCallRole",
      "kind": "LinkedField",
      "name": "onCallRoles",
      "plural": true,
      "selections": (v0/*:: as any*/),
      "storageKey": null
    }
  ],
  "type": "AgendaItem",
  "abstractKey": null
};
})();

(node as any).hash = "5ced46abd9935d43c609b9ff5a87de5e";

export default node;
