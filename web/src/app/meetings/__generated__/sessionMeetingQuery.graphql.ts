/**
 * @generated SignedSource<<d5fdab0bfcf2bc454287cca2f504aa7a>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type sessionMeetingQuery$variables = {
  id: string;
};
export type sessionMeetingQuery$data = {
  readonly meeting: {
    readonly " $fragmentSpreads": FragmentRefs<"MeetingDoc_meeting" | "MeetingScreen_meeting">;
  } | null | undefined;
};
export type sessionMeetingQuery = {
  response: sessionMeetingQuery$data;
  variables: sessionMeetingQuery$variables;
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
  "name": "title",
  "storageKey": null
},
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "status",
  "storageKey": null
},
v4 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "version",
  "storageKey": null
},
v5 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "kind",
  "storageKey": null
},
v8 = [
  (v7/*:: as any*/),
  (v5/*:: as any*/),
  (v6/*:: as any*/)
],
v9 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v10 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
};
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "sessionMeetingQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "Meeting",
        "kind": "LinkedField",
        "name": "meeting",
        "plural": false,
        "selections": [
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "MeetingScreen_meeting"
          },
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "MeetingDoc_meeting"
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
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "sessionMeetingQuery",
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
          (v3/*:: as any*/),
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
            "name": "startedAt",
            "storageKey": null
          },
          {
            "alias": null,
            "args": null,
            "kind": "ScalarField",
            "name": "finishedAt",
            "storageKey": null
          },
          (v4/*:: as any*/),
          {
            "alias": null,
            "args": null,
            "concreteType": "AgendaItem",
            "kind": "LinkedField",
            "name": "items",
            "plural": true,
            "selections": [
              (v5/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "text",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Party",
                "kind": "LinkedField",
                "name": "presenterParty",
                "plural": false,
                "selections": [
                  (v6/*:: as any*/),
                  (v5/*:: as any*/),
                  (v7/*:: as any*/)
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Task",
                "kind": "LinkedField",
                "name": "tasks",
                "plural": true,
                "selections": [
                  (v2/*:: as any*/),
                  (v5/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "kind": "ScalarField",
                    "name": "open",
                    "storageKey": null
                  },
                  {
                    "alias": null,
                    "args": null,
                    "kind": "ScalarField",
                    "name": "overdue",
                    "storageKey": null
                  },
                  {
                    "alias": null,
                    "args": null,
                    "kind": "ScalarField",
                    "name": "dueDate",
                    "storageKey": null
                  },
                  (v4/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "TaskRecurrence",
                    "kind": "LinkedField",
                    "name": "recurrence",
                    "plural": false,
                    "selections": [
                      {
                        "alias": null,
                        "args": null,
                        "kind": "ScalarField",
                        "name": "__typename",
                        "storageKey": null
                      }
                    ],
                    "storageKey": null
                  },
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Party",
                    "kind": "LinkedField",
                    "name": "assigneeParties",
                    "plural": true,
                    "selections": (v8/*:: as any*/),
                    "storageKey": null
                  }
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Equipment",
                "kind": "LinkedField",
                "name": "equipment",
                "plural": true,
                "selections": [
                  (v6/*:: as any*/),
                  (v5/*:: as any*/),
                  (v3/*:: as any*/)
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "OnCallRole",
                "kind": "LinkedField",
                "name": "onCallRoles",
                "plural": true,
                "selections": [
                  (v6/*:: as any*/),
                  (v5/*:: as any*/),
                  (v4/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Party",
                    "kind": "LinkedField",
                    "name": "primaryParty",
                    "plural": false,
                    "selections": (v8/*:: as any*/),
                    "storageKey": null
                  },
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Party",
                    "kind": "LinkedField",
                    "name": "secondaryParties",
                    "plural": true,
                    "selections": (v8/*:: as any*/),
                    "storageKey": null
                  }
                ],
                "storageKey": null
              },
              (v4/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "taskIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "equipmentIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "onCallRoleIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "calendarEventIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "reservationIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "photoAssetIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "noteIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "documentIds",
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "CalendarEventOccurrence",
                "kind": "LinkedField",
                "name": "calendarEvents",
                "plural": true,
                "selections": [
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "CalendarEvent",
                    "kind": "LinkedField",
                    "name": "event",
                    "plural": false,
                    "selections": [
                      (v5/*:: as any*/),
                      (v2/*:: as any*/),
                      {
                        "alias": null,
                        "args": null,
                        "kind": "ScalarField",
                        "name": "repeat",
                        "storageKey": null
                      }
                    ],
                    "storageKey": null
                  },
                  (v9/*:: as any*/),
                  (v10/*:: as any*/),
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
                  }
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "EquipmentReservation",
                "kind": "LinkedField",
                "name": "reservations",
                "plural": true,
                "selections": [
                  (v5/*:: as any*/),
                  (v9/*:: as any*/),
                  (v10/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "kind": "ScalarField",
                    "name": "reservedFor",
                    "storageKey": null
                  },
                  {
                    "alias": null,
                    "args": null,
                    "concreteType": "Equipment",
                    "kind": "LinkedField",
                    "name": "equipment",
                    "plural": true,
                    "selections": [
                      (v6/*:: as any*/),
                      (v5/*:: as any*/)
                    ],
                    "storageKey": null
                  }
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Asset",
                "kind": "LinkedField",
                "name": "photos",
                "plural": true,
                "selections": [
                  (v5/*:: as any*/),
                  {
                    "alias": null,
                    "args": null,
                    "kind": "ScalarField",
                    "name": "takenAt",
                    "storageKey": null
                  },
                  {
                    "alias": "thumbUrl",
                    "args": [
                      {
                        "kind": "Literal",
                        "name": "variant",
                        "value": "THUMB"
                      }
                    ],
                    "kind": "ScalarField",
                    "name": "url",
                    "storageKey": "url(variant:\"THUMB\")"
                  },
                  {
                    "alias": "fullUrl",
                    "args": [
                      {
                        "kind": "Literal",
                        "name": "variant",
                        "value": "FULL"
                      }
                    ],
                    "kind": "ScalarField",
                    "name": "url",
                    "storageKey": "url(variant:\"FULL\")"
                  }
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Note",
                "kind": "LinkedField",
                "name": "notes",
                "plural": true,
                "selections": [
                  (v5/*:: as any*/),
                  (v2/*:: as any*/)
                ],
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Document",
                "kind": "LinkedField",
                "name": "documents",
                "plural": true,
                "selections": [
                  (v5/*:: as any*/),
                  (v2/*:: as any*/),
                  (v7/*:: as any*/)
                ],
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v5/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "e357ba25b20c67299a57820ca76c9b58",
    "id": null,
    "metadata": {},
    "name": "sessionMeetingQuery",
    "operationKind": "query",
    "text": "query sessionMeetingQuery(\n  $id: ID!\n) {\n  meeting(id: $id) {\n    ...MeetingScreen_meeting\n    ...MeetingDoc_meeting\n    id\n  }\n}\n\nfragment AddPanel_item on AgendaItem {\n  taskIds\n  equipmentIds\n  onCallRoleIds\n  calendarEventIds\n  reservationIds\n  photoAssetIds\n  noteIds\n  documentIds\n}\n\nfragment AgendaRail_item on AgendaItem {\n  id\n  text\n  presenterParty {\n    name\n    id\n  }\n  tasks {\n    title\n    id\n  }\n  equipment {\n    name\n    id\n  }\n  onCallRoles {\n    name\n    id\n  }\n}\n\nfragment Bullet_item on AgendaItem {\n  id\n  version\n  text\n  taskIds\n  equipmentIds\n  onCallRoleIds\n  calendarEventIds\n  reservationIds\n  photoAssetIds\n  noteIds\n  documentIds\n  presenterParty {\n    kind\n    id\n    name\n  }\n  tasks {\n    id\n    title\n    open\n    overdue\n    dueDate\n    assigneeParties {\n      kind\n      id\n      name\n    }\n    ...TaskRow_task\n  }\n  equipment {\n    id\n    name\n    status\n    ...EquipmentRow_equipment\n  }\n  onCallRoles {\n    id\n    name\n    primaryParty {\n      name\n      id\n    }\n    ...RoleRow_role\n  }\n  calendarEvents {\n    startTime\n    endTime\n    startDate\n    endDate\n    event {\n      id\n      title\n    }\n    ...EventRow_occurrence\n  }\n  reservations {\n    id\n    startTime\n    endTime\n    reservedFor\n    equipment {\n      name\n      id\n    }\n    ...ReservationRow_reservation\n  }\n  photos {\n    id\n    takenAt\n    thumbUrl: url(variant: THUMB)\n    fullUrl: url(variant: FULL)\n  }\n  notes {\n    id\n    title\n  }\n  documents {\n    id\n    title\n    kind\n  }\n}\n\nfragment EquipmentRow_equipment on Equipment {\n  id\n  name\n  status\n}\n\nfragment EventRow_occurrence on CalendarEventOccurrence {\n  startTime\n  endTime\n  startDate\n  endDate\n  event {\n    id\n    title\n    repeat\n  }\n}\n\nfragment MeetingDoc_meeting on Meeting {\n  title\n  startsAt\n  status\n  ...MeetingHeader_meeting\n  items {\n    id\n    ...Bullet_item\n  }\n}\n\nfragment MeetingHeader_meeting on Meeting {\n  startsAt\n  startedAt\n  finishedAt\n  status\n  version\n}\n\nfragment MeetingScreen_meeting on Meeting {\n  title\n  status\n  ...MeetingHeader_meeting\n  items {\n    id\n    text\n    ...AgendaRail_item\n    ...TopicView_item\n    ...AddPanel_item\n  }\n}\n\nfragment ReservationRow_reservation on EquipmentReservation {\n  id\n  startTime\n  endTime\n  reservedFor\n  equipment {\n    name\n    id\n  }\n}\n\nfragment RoleRow_role on OnCallRole {\n  id\n  name\n  version\n  primaryParty {\n    kind\n    id\n    name\n  }\n  secondaryParties {\n    kind\n    id\n    name\n  }\n}\n\nfragment TaskRow_task on Task {\n  id\n  title\n  open\n  overdue\n  dueDate\n  version\n  recurrence {\n    __typename\n  }\n  assigneeParties {\n    kind\n    id\n    name\n  }\n}\n\nfragment TopicView_item on AgendaItem {\n  id\n  version\n  text\n  taskIds\n  equipmentIds\n  onCallRoleIds\n  calendarEventIds\n  reservationIds\n  photoAssetIds\n  noteIds\n  documentIds\n  presenterParty {\n    kind\n    id\n    name\n  }\n  tasks {\n    id\n    ...TaskRow_task\n  }\n  equipment {\n    id\n    ...EquipmentRow_equipment\n  }\n  onCallRoles {\n    id\n    ...RoleRow_role\n  }\n  calendarEvents {\n    event {\n      id\n    }\n    ...EventRow_occurrence\n  }\n  reservations {\n    id\n    ...ReservationRow_reservation\n  }\n  photos {\n    id\n    takenAt\n    thumbUrl: url(variant: THUMB)\n    fullUrl: url(variant: FULL)\n  }\n  notes {\n    id\n    title\n  }\n  documents {\n    id\n    title\n    kind\n  }\n}\n"
  }
};
})();

(node as any).hash = "1bfa263721d41f11e1f67dd62ac1b7c3";

export default node;
