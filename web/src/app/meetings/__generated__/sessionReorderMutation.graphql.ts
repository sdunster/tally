/**
 * @generated SignedSource<<78e779653b114e6f5d22e7d28f91963e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type sessionReorderMutation$variables = {
  itemIds: ReadonlyArray<string>;
  meetingId: string;
};
export type sessionReorderMutation$data = {
  readonly reorderAgendaItems: ReadonlyArray<{
    readonly id: string;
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
    "alias": null,
    "args": [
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
    "concreteType": "AgendaItem",
    "kind": "LinkedField",
    "name": "reorderAgendaItems",
    "plural": true,
    "selections": [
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
    "selections": (v2/*:: as any*/),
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
    "selections": (v2/*:: as any*/)
  },
  "params": {
    "cacheID": "a12c2416b674a125088792a7a64a5c98",
    "id": null,
    "metadata": {},
    "name": "sessionReorderMutation",
    "operationKind": "mutation",
    "text": "mutation sessionReorderMutation(\n  $meetingId: ID!\n  $itemIds: [ID!]!\n) {\n  reorderAgendaItems(meetingId: $meetingId, itemIds: $itemIds) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "187d8e97c61d8fc282a9a05cc0085a74";

export default node;
