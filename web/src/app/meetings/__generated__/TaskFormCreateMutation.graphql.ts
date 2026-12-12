/**
 * @generated SignedSource<<9c4b71eb37a2f34aacea1f2db0fc1a3e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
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
export type TaskFormCreateMutation$variables = {
  assigneeParties?: ReadonlyArray<PartyInput> | null | undefined;
  dueDate?: string | null | undefined;
  title: string;
  unitId: string;
};
export type TaskFormCreateMutation$data = {
  readonly createTask: {
    readonly id: string;
  };
};
export type TaskFormCreateMutation = {
  response: TaskFormCreateMutation$data;
  variables: TaskFormCreateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "assigneeParties"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "dueDate"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v4 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "assigneeParties",
        "variableName": "assigneeParties"
      },
      {
        "kind": "Variable",
        "name": "dueDate",
        "variableName": "dueDate"
      },
      {
        "kind": "Variable",
        "name": "locationId",
        "variableName": "unitId"
      },
      {
        "kind": "Variable",
        "name": "title",
        "variableName": "title"
      }
    ],
    "concreteType": "Task",
    "kind": "LinkedField",
    "name": "createTask",
    "plural": false,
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
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "TaskFormCreateMutation",
    "selections": (v4/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v3/*:: as any*/),
      (v2/*:: as any*/),
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "TaskFormCreateMutation",
    "selections": (v4/*:: as any*/)
  },
  "params": {
    "cacheID": "90453e5a92ab5ebf1715a72ba264f33e",
    "id": null,
    "metadata": {},
    "name": "TaskFormCreateMutation",
    "operationKind": "mutation",
    "text": "mutation TaskFormCreateMutation(\n  $unitId: ID!\n  $title: String!\n  $dueDate: String\n  $assigneeParties: [PartyInput!]\n) {\n  createTask(locationId: $unitId, title: $title, dueDate: $dueDate, assigneeParties: $assigneeParties) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "41722e67a8670f0cf23944368db9b815";

export default node;
