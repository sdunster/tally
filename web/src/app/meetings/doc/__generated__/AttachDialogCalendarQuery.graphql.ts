/**
 * @generated SignedSource<<e03d41d63232c7dc4866f30e5e4803e7>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EventRepeat = "DAILY" | "WEEKLY" | "%future added value";
export type AttachDialogCalendarQuery$variables = {
  from: number;
  to: number;
  unitId: string;
};
export type AttachDialogCalendarQuery$data = {
  readonly tallyLocation: {
    readonly calendarEvents: ReadonlyArray<{
      readonly endDate: string | null | undefined;
      readonly endTime: number | null | undefined;
      readonly event: {
        readonly calendar: {
          readonly name: string;
        } | null | undefined;
        readonly id: string;
        readonly repeat: EventRepeat | null | undefined;
        readonly title: string;
      };
      readonly startDate: string | null | undefined;
      readonly startTime: number | null | undefined;
    }>;
  };
};
export type AttachDialogCalendarQuery = {
  response: AttachDialogCalendarQuery$data;
  variables: AttachDialogCalendarQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "from"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "to"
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
v4 = [
  {
    "kind": "Variable",
    "name": "from",
    "variableName": "from"
  },
  {
    "kind": "Variable",
    "name": "to",
    "variableName": "to"
  }
],
v5 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
},
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startDate",
  "storageKey": null
},
v8 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endDate",
  "storageKey": null
},
v9 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v10 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "title",
  "storageKey": null
},
v11 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "repeat",
  "storageKey": null
},
v12 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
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
    "name": "AttachDialogCalendarQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v4/*:: as any*/),
            "concreteType": "CalendarEventOccurrence",
            "kind": "LinkedField",
            "name": "calendarEvents",
            "plural": true,
            "selections": [
              (v5/*:: as any*/),
              (v6/*:: as any*/),
              (v7/*:: as any*/),
              (v8/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "CalendarEvent",
                "kind": "LinkedField",
                "name": "event",
                "plural": false,
                "selections": [
                  (v9/*:: as any*/),
                  (v10/*:: as any*/),
                  (v11/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Calendar",
                    "kind": "LinkedField",
                    "name": "calendar",
                    "plural": false,
                    "selections": [
                      (v12/*:: as any*/)
                    ],
                    "storageKey": null
                  }
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          }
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
      (v2/*:: as any*/),
      (v0/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "AttachDialogCalendarQuery",
    "selections": [
      {
        "alias": null,
        "args": (v3/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": null,
            "args": (v4/*:: as any*/),
            "concreteType": "CalendarEventOccurrence",
            "kind": "LinkedField",
            "name": "calendarEvents",
            "plural": true,
            "selections": [
              (v5/*:: as any*/),
              (v6/*:: as any*/),
              (v7/*:: as any*/),
              (v8/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "CalendarEvent",
                "kind": "LinkedField",
                "name": "event",
                "plural": false,
                "selections": [
                  (v9/*:: as any*/),
                  (v10/*:: as any*/),
                  (v11/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Calendar",
                    "kind": "LinkedField",
                    "name": "calendar",
                    "plural": false,
                    "selections": [
                      (v12/*:: as any*/),
                      (v9/*:: as any*/)
                    ],
                    "storageKey": null
                  }
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v9/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "cf7d963741e3aa5d5a247f0b993d3690",
    "id": null,
    "metadata": {},
    "name": "AttachDialogCalendarQuery",
    "operationKind": "query",
    "text": "query AttachDialogCalendarQuery(\n  $unitId: ID!\n  $from: Int!\n  $to: Int!\n) {\n  tallyLocation(id: $unitId) {\n    calendarEvents(from: $from, to: $to) {\n      startTime\n      endTime\n      startDate\n      endDate\n      event {\n        id\n        title\n        repeat\n        calendar {\n          name\n          id\n        }\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "8383990b4936feb22b7ddb1cd399740d";

export default node;
