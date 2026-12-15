/**
 * @generated SignedSource<<45c667b9119dc28bf74c532c1741b269>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type MeetingFormTestQuery$variables = Record<PropertyKey, never>;
export type MeetingFormTestQuery$data = {
  readonly meeting: {
    readonly " $fragmentSpreads": FragmentRefs<"MeetingForm_meeting">;
  } | null | undefined;
};
export type MeetingFormTestQuery = {
  response: MeetingFormTestQuery$data;
  variables: MeetingFormTestQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "kind": "Literal",
    "name": "id",
    "value": "m"
  }
];
return {
  "fragment": {
    "argumentDefinitions": [],
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingFormTestQuery",
    "selections": [
      {
        "alias": null,
        "args": (v0/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "meeting",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "MeetingForm_meeting"
          }
        ],
        "storageKey": "meeting(id:\"m\")"
      }
    ],
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [],
    "kind": "Operation",
    "name": "MeetingFormTestQuery",
    "selections": [
      {
        "alias": null,
        "args": (v0/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "meeting",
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
        "storageKey": "meeting(id:\"m\")"
      }
    ]
  },
  "params": {
    "cacheID": "8ddd0baa97ceff94557d03ab4e4c594a",
    "id": null,
    "metadata": {},
    "name": "MeetingFormTestQuery",
    "operationKind": "query",
    "text": "query MeetingFormTestQuery {\n  meeting(id: \"m\") {\n    ...MeetingForm_meeting\n    id\n  }\n}\n\nfragment MeetingForm_meeting on Meeting {\n  id\n  title\n  description\n  startsAt\n  startedAt\n  finishedAt\n  version\n}\n"
  }
};
})();

(node as any).hash = "3943b2000c3dc9985325c31226b7353e";

export default node;
