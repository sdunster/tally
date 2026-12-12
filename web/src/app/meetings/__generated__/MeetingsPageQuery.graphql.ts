/**
 * @generated SignedSource<<f938f58e2409ee7a765c5efd7831bb25>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type MeetingStatus = "FINISHED" | "IN_PROGRESS" | "PLANNED" | "%future added value";
export type MeetingsPageQuery$variables = {
  today: number;
  unitId: string;
};
export type MeetingsPageQuery$data = {
  readonly tallyLocation: {
    readonly past: ReadonlyArray<{
      readonly id: string;
      readonly items: ReadonlyArray<{
        readonly id: string;
      }>;
      readonly startsAt: number;
      readonly status: MeetingStatus;
      readonly title: string;
    }>;
    readonly upcoming: ReadonlyArray<{
      readonly id: string;
      readonly items: ReadonlyArray<{
        readonly id: string;
      }>;
      readonly startsAt: number;
      readonly status: MeetingStatus;
      readonly title: string;
    }>;
  };
};
export type MeetingsPageQuery = {
  response: MeetingsPageQuery$data;
  variables: MeetingsPageQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "today"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v2 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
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
  (v3/*:: as any*/),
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
    "name": "startsAt",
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
    "concreteType": "AgendaItem",
    "kind": "LinkedField",
    "name": "items",
    "plural": true,
    "selections": [
      (v3/*:: as any*/)
    ],
    "storageKey": null
  }
],
v5 = {
  "alias": "upcoming",
  "args": [
    {
      "kind": "Variable",
      "name": "startsAfter",
      "variableName": "today"
    }
  ],
  "concreteType": "Meeting",
  "kind": "LinkedField",
  "name": "meetings",
  "plural": true,
  "selections": (v4/*:: as any*/),
  "storageKey": null
},
v6 = {
  "alias": "past",
  "args": [
    {
      "kind": "Literal",
      "name": "limit",
      "value": 20
    },
    {
      "kind": "Literal",
      "name": "newestFirst",
      "value": true
    },
    {
      "kind": "Variable",
      "name": "startsBefore",
      "variableName": "today"
    }
  ],
  "concreteType": "Meeting",
  "kind": "LinkedField",
  "name": "meetings",
  "plural": true,
  "selections": (v4/*:: as any*/),
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "MeetingsPageQuery",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v5/*:: as any*/),
          (v6/*:: as any*/)
        ],
        "storageKey": null
      }
    ],
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v1/*:: as any*/),
      (v0/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "MeetingsPageQuery",
    "selections": [
      {
        "alias": null,
        "args": (v2/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v5/*:: as any*/),
          (v6/*:: as any*/),
          (v3/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "593143d42dca5ff440bd4a96d598f5a3",
    "id": null,
    "metadata": {},
    "name": "MeetingsPageQuery",
    "operationKind": "query",
    "text": "query MeetingsPageQuery(\n  $unitId: ID!\n  $today: Int!\n) {\n  tallyLocation(id: $unitId) {\n    upcoming: meetings(startsAfter: $today) {\n      id\n      title\n      startsAt\n      status\n      items {\n        id\n      }\n    }\n    past: meetings(startsBefore: $today, newestFirst: true, limit: 20) {\n      id\n      title\n      startsAt\n      status\n      items {\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "ebbe3c0733bfaebf9e0eb0620655592d";

export default node;
