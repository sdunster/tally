/**
 * @generated SignedSource<<dcfb434498fcbeead50efc55a5d0e509>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type sessionDeleteTopicMutation$variables = {
  id: string;
};
export type sessionDeleteTopicMutation$data = {
  readonly deleteAgendaItem: string;
};
export type sessionDeleteTopicMutation = {
  response: sessionDeleteTopicMutation$data;
  variables: sessionDeleteTopicMutation$variables;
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
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "id",
        "variableName": "id"
      }
    ],
    "kind": "ScalarField",
    "name": "deleteAgendaItem",
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "sessionDeleteTopicMutation",
    "selections": (v1/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "sessionDeleteTopicMutation",
    "selections": (v1/*:: as any*/)
  },
  "params": {
    "cacheID": "eb040195d6b18702bb80ae0d3ec40b03",
    "id": null,
    "metadata": {},
    "name": "sessionDeleteTopicMutation",
    "operationKind": "mutation",
    "text": "mutation sessionDeleteTopicMutation(\n  $id: ID!\n) {\n  deleteAgendaItem(id: $id)\n}\n"
  }
};
})();

(node as any).hash = "941402ed0aa3320f0b022cf06e0121d4";

export default node;
