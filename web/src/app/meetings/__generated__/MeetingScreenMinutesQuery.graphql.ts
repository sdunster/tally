/**
 * @generated SignedSource<<33c4fac2dec9404c7ffb2a6fb9ecfe34>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type MeetingScreenMinutesQuery$variables = {
  id: string;
};
export type MeetingScreenMinutesQuery$data = {
  readonly meeting: {
    readonly minutes: string;
  } | null | undefined;
};
export type MeetingScreenMinutesQuery = {
  response: MeetingScreenMinutesQuery$data;
  variables: MeetingScreenMinutesQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "id"
  }
],
v1 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  }
],
v2 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "minutes",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingScreenMinutesQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "meeting",
        "plural": false,
        "selections": [
          (v2/*:: as any*/)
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
    "name": "MeetingScreenMinutesQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "meeting",
        "plural": false,
        "selections": [
          (v2/*:: as any*/),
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
    ]
  },
  "params": {
    "cacheID": "6bc67b3770aa9b0429d8cc560d961501",
    "id": null,
    "metadata": {},
    "name": "MeetingScreenMinutesQuery",
    "operationKind": "query",
    "text": "query MeetingScreenMinutesQuery(\n  $id: ID!\n) {\n  meeting(id: $id) {\n    minutes\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "58fbf78bb6bfbd874a13f2e8618cea5e";

export default node;
