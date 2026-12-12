/**
 * @generated SignedSource<<fe607c874062ff5c84f8f1a3f2f4c880>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type MeetingHeaderStartMutation$variables = {
  expectedVersion: number;
  id: string;
};
export type MeetingHeaderStartMutation$data = {
  readonly startMeeting: {
    readonly " $fragmentSpreads": FragmentRefs<"MeetingHeader_meeting">;
  };
};
export type MeetingHeaderStartMutation = {
  response: MeetingHeaderStartMutation$data;
  variables: MeetingHeaderStartMutation$variables;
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
v2 = [
  {
    "kind": "Variable",
    "name": "expectedVersion",
    "variableName": "expectedVersion"
  },
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingHeaderStartMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "startMeeting",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "MeetingHeader_meeting"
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
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "MeetingHeaderStartMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "startMeeting",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "startsAt",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "startedAt",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "finishedAt",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "status",
            "storageKey": null
          },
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
    "cacheID": "8ffd44d5ee891e6c00bdc58072e916e1",
    "id": null,
    "metadata": {},
    "name": "MeetingHeaderStartMutation",
    "operationKind": "mutation",
    "text": "mutation MeetingHeaderStartMutation(\n  $id: ID!\n  $expectedVersion: Int!\n) {\n  startMeeting(id: $id, expectedVersion: $expectedVersion) {\n    ...MeetingHeader_meeting\n    id\n  }\n}\n\nfragment MeetingHeader_meeting on Meeting {\n  startsAt\n  startedAt\n  finishedAt\n  status\n  version\n}\n"
  }
};
})();

(node as any).hash = "9199103a245bf61b3b23862d3761ec60";

export default node;
