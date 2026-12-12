/**
 * @generated SignedSource<<218a3bd8bf409f4a9f7f8ff1170ad094>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type AttachDialogOnCallQuery$variables = {
  unitId: string;
};
export type AttachDialogOnCallQuery$data = {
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
export type AttachDialogOnCallQuery = {
  response: AttachDialogOnCallQuery$data;
  variables: AttachDialogOnCallQuery$variables;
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
    "name": "AttachDialogOnCallQuery",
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
    "name": "AttachDialogOnCallQuery",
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
    "cacheID": "fd29257d0d6e521eeaba3769414cc439",
    "id": null,
    "metadata": {},
    "name": "AttachDialogOnCallQuery",
    "operationKind": "query",
    "text": "query AttachDialogOnCallQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    onCallRoles {\n      id\n      name\n      primaryParty {\n        name\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "faf2dcacc753bb1918a93376b448d884";

export default node;
