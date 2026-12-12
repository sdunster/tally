/**
 * @generated SignedSource<<a976beca1744974ab7c2e078751bbca3>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type MeetingsPageCreateMutation$variables = {
  startsAt: number;
  title: string;
  unitId: string;
};
export type MeetingsPageCreateMutation$data = {
  readonly createMeeting: {
    readonly id: string;
  };
};
export type MeetingsPageCreateMutation = {
  response: MeetingsPageCreateMutation$data;
  variables: MeetingsPageCreateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startsAt"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v3 = [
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
        "name": "startsAt",
        "variableName": "startsAt"
      },
      {
        "kind": "Variable",
        "name": "title",
        "variableName": "title"
      }
    ],
    "concreteType": "Meeting",
    "kind": "LinkedField",
    "name": "createMeeting",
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
      (v2/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingsPageCreateMutation",
    "selections": (v3/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v2/*:: as any*/),
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "MeetingsPageCreateMutation",
    "selections": (v3/*:: as any*/)
  },
  "params": {
    "cacheID": "411181c654c131522b95034682f13b7c",
    "id": null,
    "metadata": {},
    "name": "MeetingsPageCreateMutation",
    "operationKind": "mutation",
    "text": "mutation MeetingsPageCreateMutation(\n  $unitId: ID!\n  $title: String!\n  $startsAt: Int!\n) {\n  createMeeting(locationId: $unitId, title: $title, startsAt: $startsAt) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "b53679e4f65db7808821659e54e1009e";

export default node;
