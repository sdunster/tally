/**
 * @generated SignedSource<<7b628d586c6fef207dbbc529d3fd060e>>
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
export type RoleRowSwapMutation$variables = {
  expectedVersion: number;
  id: string;
  primaryParty?: PartyInput | null | undefined;
  secondaryParties?: ReadonlyArray<PartyInput> | null | undefined;
};
export type RoleRowSwapMutation$data = {
  readonly updateOnCallRole: {
    readonly " $fragmentSpreads": FragmentRefs<"RoleRow_role">;
  };
};
export type RoleRowSwapMutation = {
  response: RoleRowSwapMutation$data;
  variables: RoleRowSwapMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "expectedVersion"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "primaryParty"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "secondaryParties"
},
v4 = [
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
    "name": "primaryParty",
    "variableName": "primaryParty"
  },
  {
    "kind": "Variable",
    "name": "secondaryParties",
    "variableName": "secondaryParties"
  }
],
v5 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v7 = [
  {
    "alias": null,
    "args": null,
    "kind": "ScalarField",
    "name": "kind",
    "storageKey": null
  },
  (v5/*:: as any*/),
  (v6/*:: as any*/)
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "RoleRowSwapMutation",
    "selections": [
      {
        "alias": null,
        "args": (v4/*:: as any*/),
        "concreteType": "OnCallRole",
        "kind": "LinkedField",
        "name": "updateOnCallRole",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "RoleRow_role"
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
      (v0/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "RoleRowSwapMutation",
    "selections": [
      {
        "alias": null,
        "args": (v4/*:: as any*/),
        "concreteType": "OnCallRole",
        "kind": "LinkedField",
        "name": "updateOnCallRole",
        "plural": false,
        "selections": [
          (v5/*:: as any*/),
          (v6/*:: as any*/),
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
            "selections": (v7/*:: as any*/),
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "concreteType": "Party",
            "kind": "LinkedField",
            "name": "secondaryParties",
            "plural": true,
            "selections": (v7/*:: as any*/),
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "42bf083d38b1b7c92313b1159e943985",
    "id": null,
    "metadata": {},
    "name": "RoleRowSwapMutation",
    "operationKind": "mutation",
    "text": "mutation RoleRowSwapMutation(\n  $id: ID!\n  $expectedVersion: Int!\n  $primaryParty: PartyInput\n  $secondaryParties: [PartyInput!]\n) {\n  updateOnCallRole(id: $id, expectedVersion: $expectedVersion, primaryParty: $primaryParty, secondaryParties: $secondaryParties) {\n    ...RoleRow_role\n    id\n  }\n}\n\nfragment RoleRow_role on OnCallRole {\n  id\n  name\n  version\n  primaryParty {\n    kind\n    id\n    name\n  }\n  secondaryParties {\n    kind\n    id\n    name\n  }\n}\n"
  }
};
})();

(node as any).hash = "63e335776d439e0fe30ba7053ec80ab4";

export default node;
