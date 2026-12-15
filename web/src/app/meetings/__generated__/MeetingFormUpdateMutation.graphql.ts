/**
 * @generated SignedSource<<24e6082c1bc8be3e549f4d78f762c0d2>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type MeetingFormUpdateMutation$variables = {
  description?: string | null | undefined;
  expectedVersion: number;
  finishedAt?: number | null | undefined;
  id: string;
  startedAt?: number | null | undefined;
  startsAt?: number | null | undefined;
  title?: string | null | undefined;
};
export type MeetingFormUpdateMutation$data = {
  readonly updateMeeting: {
    readonly " $fragmentSpreads": FragmentRefs<"MeetingForm_meeting">;
  };
};
export type MeetingFormUpdateMutation = {
  response: MeetingFormUpdateMutation$data;
  variables: MeetingFormUpdateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "description"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "expectedVersion"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "finishedAt"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startedAt"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startsAt"
},
v6 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v7 = [
  {
    "kind": "Variable",
    "name": "description",
    "variableName": "description"
  },
  {
    "kind": "Variable",
    "name": "expectedVersion",
    "variableName": "expectedVersion"
  },
  {
    "kind": "Variable",
    "name": "finishedAt",
    "variableName": "finishedAt"
  },
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "id"
  },
  {
    "kind": "Variable",
    "name": "startedAt",
    "variableName": "startedAt"
  },
  {
    "kind": "Variable",
    "name": "startsAt",
    "variableName": "startsAt"
  },
  {
    "kind": "Variable",
    "name": "title",
    "variableName": "title"
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/),
      (v6/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingFormUpdateMutation",
    "selections": [
      {
        "alias": null,
        "args": (v7/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "updateMeeting",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "MeetingForm_meeting"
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
      (v3/*:: as any*/),
      (v1/*:: as any*/),
      (v6/*:: as any*/),
      (v0/*:: as any*/),
      (v5/*:: as any*/),
      (v4/*:: as any*/),
      (v2/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "MeetingFormUpdateMutation",
    "selections": [
      {
        "alias": null,
        "args": (v7/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "updateMeeting",
        "plural": false,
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
            "name": "title",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "description",
            "storageKey": null
          },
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
            "name": "version",
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "6dd12c0814ef33fd48b0d4f48755bcfb",
    "id": null,
    "metadata": {},
    "name": "MeetingFormUpdateMutation",
    "operationKind": "mutation",
    "text": "mutation MeetingFormUpdateMutation(\n  $id: ID!\n  $expectedVersion: Int!\n  $title: String\n  $description: String\n  $startsAt: Int\n  $startedAt: Int\n  $finishedAt: Int\n) {\n  updateMeeting(id: $id, expectedVersion: $expectedVersion, title: $title, description: $description, startsAt: $startsAt, startedAt: $startedAt, finishedAt: $finishedAt) {\n    ...MeetingForm_meeting\n    id\n  }\n}\n\nfragment MeetingForm_meeting on Meeting {\n  id\n  title\n  description\n  startsAt\n  startedAt\n  finishedAt\n  version\n}\n"
  }
};
})();

(node as any).hash = "1c7883a2c8b898ac60a36f38a83858a5";

export default node;
