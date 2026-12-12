/**
 * @generated SignedSource<<0dfcd6808749dcfc05c7e80ba08e5a64>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EventRepeat = "DAILY" | "WEEKLY" | "%future added value";
export type EventFormQuery$variables = {
  editing: boolean;
  id: string;
  unitId: string;
};
export type EventFormQuery$data = {
  readonly calendarEvent?: {
    readonly allDay: boolean;
    readonly calendarId: string | null | undefined;
    readonly description: string;
    readonly endDate: string | null | undefined;
    readonly endTime: number | null | undefined;
    readonly id: string;
    readonly repeat: EventRepeat | null | undefined;
    readonly startDate: string | null | undefined;
    readonly startTime: number | null | undefined;
    readonly title: string;
    readonly version: number;
  } | null | undefined;
  readonly tallyLocation: {
    readonly calendars: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
    }>;
  };
};
export type EventFormQuery = {
  response: EventFormQuery$data;
  variables: EventFormQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "editing"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v3 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v4 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v5 = {
  "alias": null,
  "args": null,
  "concreteType": "Calendar",
  "kind": "LinkedField",
  "name": "calendars",
  "plural": true,
  "selections": [
    (v4/*:: as any*/),
    {
      "alias": null,
      "args": null,
      "kind": "ScalarField",
      "name": "name",
      "storageKey": null
    }
  ],
  "storageKey": null
},
v6 = {
  "condition": "editing",
  "kind": "Condition",
  "passingValue": true,
  "selections": [
    {
      "alias": null,
      "args": [
        {
          "kind": "Variable",
          "name": "id",
          "variableName": "id"
        }
      ],
      "concreteType": "CalendarEvent",
      "kind": "LinkedField",
      "name": "calendarEvent",
      "plural": false,
      "selections": [
        (v4/*:: as any*/),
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
          "name": "allDay",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "startTime",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "endTime",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "startDate",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "endDate",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "repeat",
          "storageKey": null
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "calendarId",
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
};
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "EventFormQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v5/*:: as any*/)
        ],
        "storageKey": null
      },
      (v6/*:: as any*/)
    ],
    "type": "QueryRoot",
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
    "name": "EventFormQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          (v5/*:: as any*/),
          (v4/*:: as any*/)
        ],
        "storageKey": null
      },
      (v6/*:: as any*/)
    ]
  },
  "params": {
    "cacheID": "8be6bd6d3daf7668631e8bf4c54a3df9",
    "id": null,
    "metadata": {},
    "name": "EventFormQuery",
    "operationKind": "query",
    "text": "query EventFormQuery(\n  $unitId: ID!\n  $id: ID!\n  $editing: Boolean!\n) {\n  tallyLocation(id: $unitId) {\n    calendars {\n      id\n      name\n    }\n    id\n  }\n  calendarEvent(id: $id) @include(if: $editing) {\n    id\n    title\n    description\n    allDay\n    startTime\n    endTime\n    startDate\n    endDate\n    repeat\n    calendarId\n    version\n  }\n}\n"
  }
};
})();

(node as any).hash = "e2eaad78897065f75f8885e04672cb97";

export default node;
