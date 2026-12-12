/**
 * @generated SignedSource<<e7184dc186a073ac341b9b5bb9b595c4>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type AttachDialogCreateTaskMutation$variables = {
  title: string;
  unitId: string;
};
export type AttachDialogCreateTaskMutation$data = {
  readonly createTask: {
    readonly id: string;
  };
};
export type AttachDialogCreateTaskMutation = {
  response: AttachDialogCreateTaskMutation$data;
  variables: AttachDialogCreateTaskMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v2 = [
  {
    "alias": null,
    "args": [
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
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "AttachDialogCreateTaskMutation",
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
    "name": "AttachDialogCreateTaskMutation",
    "selections": (v2/*:: as any*/)
  },
  "params": {
    "cacheID": "cf97d4fa9ac4810c436160866d28a139",
    "id": null,
    "metadata": {},
    "name": "AttachDialogCreateTaskMutation",
    "operationKind": "mutation",
    "text": "mutation AttachDialogCreateTaskMutation(\n  $unitId: ID!\n  $title: String!\n) {\n  createTask(locationId: $unitId, title: $title) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "c50c355878ebe0bbec11aa14fe4a65f4";

export default node;
