/**
 * @generated SignedSource<<4126fc6e04e4813c9c96a6c4250f9797>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type MeetingHeaderFinishMutation$variables = {
  expectedVersion: number;
  id: string;
};
export type MeetingHeaderFinishMutation$data = {
  readonly finishMeeting: {
    readonly " $fragmentSpreads": FragmentRefs<"MeetingHeader_meeting">;
  };
};
export type MeetingHeaderFinishMutation = {
  response: MeetingHeaderFinishMutation$data;
  variables: MeetingHeaderFinishMutation$variables;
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
    "name": "MeetingHeaderFinishMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "finishMeeting",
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
    "name": "MeetingHeaderFinishMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "finishMeeting",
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
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "title",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "description",
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "301f8aa9fd9f3b7391e0eb02cc6715a8",
    "id": null,
    "metadata": {},
    "name": "MeetingHeaderFinishMutation",
    "operationKind": "mutation",
    "text": "mutation MeetingHeaderFinishMutation(\n  $id: ID!\n  $expectedVersion: Int!\n) {\n  finishMeeting(id: $id, expectedVersion: $expectedVersion) {\n    ...MeetingHeader_meeting\n    id\n  }\n}\n\nfragment MeetingForm_meeting on Meeting {\n  id\n  title\n  description\n  startsAt\n  startedAt\n  finishedAt\n  version\n}\n\nfragment MeetingHeader_meeting on Meeting {\n  startsAt\n  startedAt\n  finishedAt\n  status\n  version\n  ...MeetingForm_meeting\n}\n"
  }
};
})();

(node as any).hash = "8913fa78ffc076d845a532ddc4aab707";

export default node;
