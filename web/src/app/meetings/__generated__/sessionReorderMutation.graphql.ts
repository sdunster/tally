/**
 * @generated SignedSource<<4ff21ff5669e2e037e652983c43c183c>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type sessionReorderMutation$variables = {
  itemIds: ReadonlyArray<string>;
  meetingId: string;
};
export type sessionReorderMutation$data = {
  readonly reorderAgendaItems: ReadonlyArray<{
    readonly " $fragmentSpreads": FragmentRefs<"AgendaRail_item">;
  }>;
};
export type sessionReorderMutation = {
  response: sessionReorderMutation$data;
  variables: sessionReorderMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "itemIds"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "meetingId"
},
v2 = [
  {
    "kind": "Variable",
    "name": "itemIds",
    "variableName": "itemIds"
  },
  {
    "kind": "Variable",
    "name": "meetingId",
    "variableName": "meetingId"
  }
],
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v4 = [
  {
    "alias": null,
    "args": null,
    "kind": "ScalarField",
    "name": "name",
    "storageKey": null
  },
  (v3/*:: as any*/)
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "sessionReorderMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "AgendaItem",
        "kind": "LinkedField",
        "name": "reorderAgendaItems",
        "plural": true,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "AgendaRail_item"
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
    "name": "sessionReorderMutation",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "AgendaItem",
        "kind": "LinkedField",
        "name": "reorderAgendaItems",
        "plural": true,
        "selections": [
          (v3/*:: as any*/),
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
            "selections": (v4/*:: as any*/),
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
              },
              (v3/*:: as any*/)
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
            "selections": (v4/*:: as any*/),
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "concreteType": "OnCallRole",
            "kind": "LinkedField",
            "name": "onCallRoles",
            "plural": true,
            "selections": (v4/*:: as any*/),
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "3e80f092867dd5eceeaabb86d052cd8c",
    "id": null,
    "metadata": {},
    "name": "sessionReorderMutation",
    "operationKind": "mutation",
    "text": "mutation sessionReorderMutation(\n  $meetingId: ID!\n  $itemIds: [ID!]!\n) {\n  reorderAgendaItems(meetingId: $meetingId, itemIds: $itemIds) {\n    ...AgendaRail_item\n    id\n  }\n}\n\nfragment AgendaRail_item on AgendaItem {\n  id\n  text\n  presenterParty {\n    name\n    id\n  }\n  tasks {\n    title\n    id\n  }\n  equipment {\n    name\n    id\n  }\n  onCallRoles {\n    name\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "a5710d59058a2d651e4b2f40ac7b6aa0";

export default node;
