/**
 * @generated SignedSource<<e0674445900befa8cea1c07d1341b558>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type MeetingHeaderMinutesQuery$variables = {
  id: string;
};
export type MeetingHeaderMinutesQuery$data = {
  readonly meeting: {
    readonly minutes: string;
  } | null | undefined;
};
export type MeetingHeaderMinutesQuery = {
  response: MeetingHeaderMinutesQuery$data;
  variables: MeetingHeaderMinutesQuery$variables;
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
    "name": "MeetingHeaderMinutesQuery",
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
    "name": "MeetingHeaderMinutesQuery",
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
    "cacheID": "b5bcf7be9ac58288f4da76f7e523f892",
    "id": null,
    "metadata": {},
    "name": "MeetingHeaderMinutesQuery",
    "operationKind": "query",
    "text": "query MeetingHeaderMinutesQuery(\n  $id: ID!\n) {\n  meeting(id: $id) {\n    minutes\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "70c2c350971bf0a455e37cbabd45a5ac";

export default node;
