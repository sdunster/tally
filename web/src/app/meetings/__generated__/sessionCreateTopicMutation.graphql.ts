/**
 * @generated SignedSource<<8497333435d5aa6f7c145ab02749434c>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type PartyInput = {
  contactId?: never;
  personId: string;
  text?: never;
} | {
  contactId: string;
  personId?: never;
  text?: never;
} | {
  contactId?: never;
  personId?: never;
  text: string;
};
export type sessionCreateTopicMutation$variables = {
  calendarEventIds?: ReadonlyArray<string> | null | undefined;
  documentIds?: ReadonlyArray<string> | null | undefined;
  equipmentIds?: ReadonlyArray<string> | null | undefined;
  meetingId: string;
  noteIds?: ReadonlyArray<string> | null | undefined;
  onCallRoleIds?: ReadonlyArray<string> | null | undefined;
  photoAssetIds?: ReadonlyArray<string> | null | undefined;
  presenterParty?: PartyInput | null | undefined;
  reservationIds?: ReadonlyArray<string> | null | undefined;
  taskIds?: ReadonlyArray<string> | null | undefined;
  text?: string | null | undefined;
};
export type sessionCreateTopicMutation$data = {
  readonly createAgendaItem: {
    readonly id: string;
    readonly " $fragmentSpreads": FragmentRefs<"AgendaRail_item" | "Bullet_item" | "TopicView_item">;
  };
};
export type sessionCreateTopicMutation = {
  response: sessionCreateTopicMutation$data;
  variables: sessionCreateTopicMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "calendarEventIds"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "documentIds"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "equipmentIds"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "meetingId"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "noteIds"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "onCallRoleIds"
},
v6 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "photoAssetIds"
},
v7 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "presenterParty"
},
v8 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "reservationIds"
},
v9 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "taskIds"
},
v10 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "text"
},
v11 = [
  {
    "kind": "Variable",
    "name": "calendarEventIds",
    "variableName": "calendarEventIds"
  },
  {
    "kind": "Variable",
    "name": "documentIds",
    "variableName": "documentIds"
  },
  {
    "kind": "Variable",
    "name": "equipmentIds",
    "variableName": "equipmentIds"
  },
  {
    "kind": "Variable",
    "name": "meetingId",
    "variableName": "meetingId"
  },
  {
    "kind": "Variable",
    "name": "noteIds",
    "variableName": "noteIds"
  },
  {
    "kind": "Variable",
    "name": "onCallRoleIds",
    "variableName": "onCallRoleIds"
  },
  {
    "kind": "Variable",
    "name": "photoAssetIds",
    "variableName": "photoAssetIds"
  },
  {
    "kind": "Variable",
    "name": "presenterParty",
    "variableName": "presenterParty"
  },
  {
    "kind": "Variable",
    "name": "reservationIds",
    "variableName": "reservationIds"
  },
  {
    "kind": "Variable",
    "name": "taskIds",
    "variableName": "taskIds"
  },
  {
    "kind": "Variable",
    "name": "text",
    "variableName": "text"
  }
],
v12 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v13 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v14 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "kind",
  "storageKey": null
},
v15 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "title",
  "storageKey": null
},
v16 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "version",
  "storageKey": null
},
v17 = [
  (v14/*:: as any*/),
  (v12/*:: as any*/),
  (v13/*:: as any*/)
],
v18 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v19 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
};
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
      (v9/*:: as any*/),
      (v10/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "sessionCreateTopicMutation",
    "selections": [
      {
        "alias": null,
        "args": (v11/*:: as any*/),
        "concreteType": "AgendaItem",
        "kind": "LinkedField",
        "name": "createAgendaItem",
        "plural": false,
        "selections": [
          (v12/*:: as any*/),
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "AgendaRail_item"
          },
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "TopicView_item"
          },
          {
            "args": null,
            "kind": "FragmentSpread",
            "name": "Bullet_item"
          }
        ],
        "storageKey": null
      }
    ],
    "type": "MutationRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v3/*:: as any*/),
      (v10/*:: as any*/),
      (v7/*:: as any*/),
      (v9/*:: as any*/),
      (v2/*:: as any*/),
      (v5/*:: as any*/),
      (v0/*:: as any*/),
      (v8/*:: as any*/),
      (v6/*:: as any*/),
      (v4/*:: as any*/),
      (v1/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "sessionCreateTopicMutation",
    "selections": [
      {
        "alias": null,
        "args": (v11/*:: as any*/),
        "concreteType": "AgendaItem",
        "kind": "LinkedField",
        "name": "createAgendaItem",
        "plural": false,
        "selections": [
          (v12/*:: as any*/),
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
              (v13/*:: as any*/),
              (v12/*:: as any*/),
              (v14/*:: as any*/)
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
              (v15/*:: as any*/),
              (v12/*:: as any*/),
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
              (v16/*:: as any*/),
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
                "selections": (v17/*:: as any*/),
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
              (v13/*:: as any*/),
              (v12/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "kind": "ScalarField",
                "name": "status",
                "storageKey": null
              }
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
              (v13/*:: as any*/),
              (v12/*:: as any*/),
              (v16/*:: as any*/),
              {
                "alias": null,
                "args": null,
                "concreteType": "Party",
                "kind": "LinkedField",
                "name": "primaryParty",
                "plural": false,
                "selections": (v17/*:: as any*/),
                "storageKey": null
              },
              {
                "alias": null,
                "args": null,
                "concreteType": "Party",
                "kind": "LinkedField",
                "name": "secondaryParties",
                "plural": true,
                "selections": (v17/*:: as any*/),
                "storageKey": null
              }
            ],
            "storageKey": null
          },
          (v16/*:: as any*/),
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
                  (v12/*:: as any*/),
                  (v15/*:: as any*/),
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
              (v18/*:: as any*/),
              (v19/*:: as any*/),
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
              (v12/*:: as any*/),
              (v18/*:: as any*/),
              (v19/*:: as any*/),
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
                  (v13/*:: as any*/),
                  (v12/*:: as any*/)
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
              (v12/*:: as any*/),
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
              (v12/*:: as any*/),
              (v15/*:: as any*/)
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
              (v12/*:: as any*/),
              (v15/*:: as any*/),
              (v14/*:: as any*/)
            ],
            "storageKey": null
          }
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "4fb886de26e33c730e2ad3437eb2e585",
    "id": null,
    "metadata": {},
    "name": "sessionCreateTopicMutation",
    "operationKind": "mutation",
    "text": "mutation sessionCreateTopicMutation(\n  $meetingId: ID!\n  $text: String\n  $presenterParty: PartyInput\n  $taskIds: [ID!]\n  $equipmentIds: [ID!]\n  $onCallRoleIds: [ID!]\n  $calendarEventIds: [ID!]\n  $reservationIds: [ID!]\n  $photoAssetIds: [ID!]\n  $noteIds: [ID!]\n  $documentIds: [ID!]\n) {\n  createAgendaItem(meetingId: $meetingId, text: $text, presenterParty: $presenterParty, taskIds: $taskIds, equipmentIds: $equipmentIds, onCallRoleIds: $onCallRoleIds, calendarEventIds: $calendarEventIds, reservationIds: $reservationIds, photoAssetIds: $photoAssetIds, noteIds: $noteIds, documentIds: $documentIds) {\n    id\n    ...AgendaRail_item\n    ...TopicView_item\n    ...Bullet_item\n  }\n}\n\nfragment AgendaRail_item on AgendaItem {\n  id\n  text\n  presenterParty {\n    name\n    id\n  }\n  tasks {\n    title\n    id\n  }\n  equipment {\n    name\n    id\n  }\n  onCallRoles {\n    name\n    id\n  }\n}\n\nfragment Bullet_item on AgendaItem {\n  id\n  version\n  text\n  taskIds\n  equipmentIds\n  onCallRoleIds\n  calendarEventIds\n  reservationIds\n  photoAssetIds\n  noteIds\n  documentIds\n  presenterParty {\n    kind\n    id\n    name\n  }\n  tasks {\n    id\n    title\n    open\n    overdue\n    dueDate\n    assigneeParties {\n      kind\n      id\n      name\n    }\n    ...TaskRow_task\n  }\n  equipment {\n    id\n    name\n    status\n    ...EquipmentRow_equipment\n  }\n  onCallRoles {\n    id\n    name\n    primaryParty {\n      name\n      id\n    }\n    ...RoleRow_role\n  }\n  calendarEvents {\n    startTime\n    endTime\n    startDate\n    endDate\n    event {\n      id\n      title\n    }\n    ...EventRow_occurrence\n  }\n  reservations {\n    id\n    startTime\n    endTime\n    reservedFor\n    equipment {\n      name\n      id\n    }\n    ...ReservationRow_reservation\n  }\n  photos {\n    id\n    takenAt\n    thumbUrl: url(variant: THUMB)\n    fullUrl: url(variant: FULL)\n  }\n  notes {\n    id\n    title\n  }\n  documents {\n    id\n    title\n    kind\n  }\n}\n\nfragment EquipmentRow_equipment on Equipment {\n  id\n  name\n  status\n}\n\nfragment EventRow_occurrence on CalendarEventOccurrence {\n  startTime\n  endTime\n  startDate\n  endDate\n  event {\n    id\n    title\n    repeat\n  }\n}\n\nfragment ReservationRow_reservation on EquipmentReservation {\n  id\n  startTime\n  endTime\n  reservedFor\n  equipment {\n    name\n    id\n  }\n}\n\nfragment RoleRow_role on OnCallRole {\n  id\n  name\n  version\n  primaryParty {\n    kind\n    id\n    name\n  }\n  secondaryParties {\n    kind\n    id\n    name\n  }\n}\n\nfragment TaskRow_task on Task {\n  id\n  title\n  open\n  overdue\n  dueDate\n  version\n  recurrence {\n    __typename\n  }\n  assigneeParties {\n    kind\n    id\n    name\n  }\n}\n\nfragment TopicView_item on AgendaItem {\n  id\n  version\n  text\n  taskIds\n  equipmentIds\n  onCallRoleIds\n  calendarEventIds\n  reservationIds\n  photoAssetIds\n  noteIds\n  documentIds\n  presenterParty {\n    kind\n    id\n    name\n  }\n  tasks {\n    id\n    ...TaskRow_task\n  }\n  equipment {\n    id\n    ...EquipmentRow_equipment\n  }\n  onCallRoles {\n    id\n    ...RoleRow_role\n  }\n  calendarEvents {\n    event {\n      id\n    }\n    ...EventRow_occurrence\n  }\n  reservations {\n    id\n    ...ReservationRow_reservation\n  }\n  photos {\n    id\n    takenAt\n    thumbUrl: url(variant: THUMB)\n    fullUrl: url(variant: FULL)\n  }\n  notes {\n    id\n    title\n  }\n  documents {\n    id\n    title\n    kind\n  }\n}\n"
  }
};
})();

(node as any).hash = "8c83030a74f2188df4ac9e060f01ca8f";

export default node;
