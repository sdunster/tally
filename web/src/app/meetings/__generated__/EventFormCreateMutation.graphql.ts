/**
 * @generated SignedSource<<e1dec536269c47a8985551436de4010e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EventFormCreateMutation$variables = {
  allDay: boolean;
  calendarId?: string | null | undefined;
  description?: string | null | undefined;
  endDate?: string | null | undefined;
  endTime?: number | null | undefined;
  startDate?: string | null | undefined;
  startTime?: number | null | undefined;
  title: string;
  unitId: string;
};
export type EventFormCreateMutation$data = {
  readonly createCalendarEvent: {
    readonly id: string;
  };
};
export type EventFormCreateMutation = {
  response: EventFormCreateMutation$data;
  variables: EventFormCreateMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "allDay"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "calendarId"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "description"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "endDate"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "endTime"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startDate"
},
v6 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startTime"
},
v7 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v8 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "unitId"
},
v9 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "allDay",
        "variableName": "allDay"
      },
      {
        "kind": "Variable",
        "name": "calendarId",
        "variableName": "calendarId"
      },
      {
        "kind": "Variable",
        "name": "description",
        "variableName": "description"
      },
      {
        "kind": "Variable",
        "name": "endDate",
        "variableName": "endDate"
      },
      {
        "kind": "Variable",
        "name": "endTime",
        "variableName": "endTime"
      },
      {
        "kind": "Variable",
        "name": "locationId",
        "variableName": "unitId"
      },
      {
        "kind": "Variable",
        "name": "startDate",
        "variableName": "startDate"
      },
      {
        "kind": "Variable",
        "name": "startTime",
        "variableName": "startTime"
      },
      {
        "kind": "Variable",
        "name": "title",
        "variableName": "title"
      }
    ],
    "concreteType": "CalendarEvent",
    "kind": "LinkedField",
    "name": "createCalendarEvent",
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
      (v3/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/),
      (v6/*:: as any*/),
      (v7/*:: as any*/),
      (v8/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "EventFormCreateMutation",
    "selections": (v9/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v8/*:: as any*/),
      (v7/*:: as any*/),
      (v2/*:: as any*/),
      (v1/*:: as any*/),
      (v0/*:: as any*/),
      (v6/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "EventFormCreateMutation",
    "selections": (v9/*:: as any*/)
  },
  "params": {
    "cacheID": "96cce56b7f48e1c8ae6bf97789102172",
    "id": null,
    "metadata": {},
    "name": "EventFormCreateMutation",
    "operationKind": "mutation",
    "text": "mutation EventFormCreateMutation(\n  $unitId: ID!\n  $title: String!\n  $description: String\n  $calendarId: ID\n  $allDay: Boolean!\n  $startTime: Int\n  $endTime: Int\n  $startDate: String\n  $endDate: String\n) {\n  createCalendarEvent(locationId: $unitId, title: $title, description: $description, calendarId: $calendarId, allDay: $allDay, startTime: $startTime, endTime: $endTime, startDate: $startDate, endDate: $endDate) {\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "9a1b7e4faac84c0e4e73dcae396fc31f";

export default node;
