/**
 * @generated SignedSource<<e7291482b2b61555c23fd2ef57187b25>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type EventFormUpdateMutation$variables = {
  allDay?: boolean | null | undefined;
  calendarId?: string | null | undefined;
  description?: string | null | undefined;
  endDate?: string | null | undefined;
  endTime?: number | null | undefined;
  expectedVersion: number;
  id: string;
  startDate?: string | null | undefined;
  startTime?: number | null | undefined;
  title?: string | null | undefined;
};
export type EventFormUpdateMutation$data = {
  readonly updateCalendarEvent: {
    readonly id: string;
    readonly title: string;
  };
};
export type EventFormUpdateMutation = {
  response: EventFormUpdateMutation$data;
  variables: EventFormUpdateMutation$variables;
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
  "name": "expectedVersion"
},
v6 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "id"
},
v7 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startDate"
},
v8 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "startTime"
},
v9 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "title"
},
v10 = [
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
        "name": "expectedVersion",
        "variableName": "expectedVersion"
      },
      {
        "kind": "Variable",
        "name": "id",
        "variableName": "id"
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
    "name": "updateCalendarEvent",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "id",
        "storageKey": null
      },
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "title",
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
      (v8/*:: as any*/),
      (v9/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "EventFormUpdateMutation",
    "selections": (v10/*:: as any*/),
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v6/*:: as any*/),
      (v5/*:: as any*/),
      (v9/*:: as any*/),
      (v2/*:: as any*/),
      (v1/*:: as any*/),
      (v0/*:: as any*/),
      (v8/*:: as any*/),
      (v4/*:: as any*/),
      (v7/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "EventFormUpdateMutation",
    "selections": (v10/*:: as any*/)
  },
  "params": {
    "cacheID": "10dc160bf78655bce5cd3400bdecefba",
    "id": null,
    "metadata": {},
    "name": "EventFormUpdateMutation",
    "operationKind": "mutation",
    "text": "mutation EventFormUpdateMutation(\n  $id: ID!\n  $expectedVersion: Int!\n  $title: String\n  $description: String\n  $calendarId: ID\n  $allDay: Boolean\n  $startTime: Int\n  $endTime: Int\n  $startDate: String\n  $endDate: String\n) {\n  updateCalendarEvent(id: $id, expectedVersion: $expectedVersion, title: $title, description: $description, calendarId: $calendarId, allDay: $allDay, startTime: $startTime, endTime: $endTime, startDate: $startDate, endDate: $endDate) {\n    id\n    title\n  }\n}\n"
  }
};
})();

(node as any).hash = "d559bb74128d7271dafffbc8e58b589f";

export default node;
