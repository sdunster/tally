/**
 * @generated SignedSource<<ade2c8bfacd0b4ac212d9334b29bee4e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type AddPanelOnCallQuery$variables = {
  unitId: string;
};
export type AddPanelOnCallQuery$data = {
  readonly tallyLocation: {
    readonly onCallRoles: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly primaryParty: {
        readonly name: string;
      } | null | undefined;
    }>;
  };
};
export type AddPanelOnCallQuery = {
  response: AddPanelOnCallQuery$data;
  variables: AddPanelOnCallQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "unitId"
  }
],
v1 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v2 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "AddPanelOnCallQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": null,
            "concreteType": "OnCallRole",
            "kind": "LinkedField",
            "name": "onCallRoles",
            "plural": true,
            "selections": [
              (v2/*:: as any*/),
              (v3/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Party",
                "kind": "LinkedField",
                "name": "primaryParty",
                "plural": false,
                "selections": [
                  (v3/*:: as any*/)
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
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "AddPanelOnCallQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": null,
            "concreteType": "OnCallRole",
            "kind": "LinkedField",
            "name": "onCallRoles",
            "plural": true,
            "selections": [
              (v2/*:: as any*/),
              (v3/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Party",
                "kind": "LinkedField",
                "name": "primaryParty",
                "plural": false,
                "selections": [
                  (v3/*:: as any*/),
                  (v2/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v2/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "20073f86a0bb82ff3188bf49405b1337",
    "id": null,
    "metadata": {},
    "name": "AddPanelOnCallQuery",
    "operationKind": "query",
    "text": "query AddPanelOnCallQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    onCallRoles {\n      id\n      name\n      primaryParty {\n        name\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "4552d607e57b73ec57d83bb1d0bd2317";

export default node;
