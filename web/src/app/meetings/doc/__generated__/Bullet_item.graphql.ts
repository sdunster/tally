/**
 * @generated SignedSource<<73107fe798663a3487acde391052434d>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type DocumentKind = "NOTE" | "PDF" | "%future added value";
export type EquipmentStatus = "BORROWED" | "HAS_ISSUE" | "IN_SERVICE" | "MISSING" | "OUT_OF_SERVICE" | "%future added value";
export type PartyKind = "CONTACT" | "MEMBER" | "TEXT" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type Bullet_item$data = {
  readonly calendarEventIds: ReadonlyArray<string>;
  readonly calendarEvents: ReadonlyArray<{
    readonly endDate: string | null | undefined;
    readonly endTime: number | null | undefined;
    readonly event: {
      readonly id: string;
      readonly title: string;
    };
    readonly startDate: string | null | undefined;
    readonly startTime: number | null | undefined;
    readonly " $fragmentSpreads": FragmentRefs<"EventRow_occurrence">;
  }>;
  readonly documentIds: ReadonlyArray<string>;
  readonly documents: ReadonlyArray<{
    readonly id: string;
    readonly kind: DocumentKind;
    readonly title: string;
  }>;
  readonly equipment: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly status: EquipmentStatus;
    readonly " $fragmentSpreads": FragmentRefs<"EquipmentRow_equipment">;
  }>;
  readonly equipmentIds: ReadonlyArray<string>;
  readonly id: string;
  readonly noteIds: ReadonlyArray<string>;
  readonly notes: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
  }>;
  readonly onCallRoleIds: ReadonlyArray<string>;
  readonly onCallRoles: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly primaryParty: {
      readonly name: string;
    } | null | undefined;
    readonly " $fragmentSpreads": FragmentRefs<"RoleRow_role">;
  }>;
  readonly photoAssetIds: ReadonlyArray<string>;
  readonly photos: ReadonlyArray<{
    readonly fullUrl: string | null | undefined;
    readonly id: string;
    readonly takenAt: number | null | undefined;
    readonly thumbUrl: string | null | undefined;
  }>;
  readonly presenterParty: {
    readonly id: string | null | undefined;
    readonly kind: PartyKind;
    readonly name: string;
  } | null | undefined;
  readonly reservationIds: ReadonlyArray<string>;
  readonly reservations: ReadonlyArray<{
    readonly endTime: number;
    readonly equipment: ReadonlyArray<{
      readonly name: string;
    }>;
    readonly id: string;
    readonly reservedFor: string;
    readonly startTime: number;
    readonly " $fragmentSpreads": FragmentRefs<"ReservationRow_reservation">;
  }>;
  readonly taskIds: ReadonlyArray<string>;
  readonly tasks: ReadonlyArray<{
    readonly assigneeParties: ReadonlyArray<{
      readonly id: string | null | undefined;
      readonly kind: PartyKind;
      readonly name: string;
    }>;
    readonly dueDate: string | null | undefined;
    readonly id: string;
    readonly open: boolean;
    readonly overdue: boolean;
    readonly title: string;
    readonly " $fragmentSpreads": FragmentRefs<"TaskRow_task">;
  }>;
  readonly text: string;
  readonly version: number;
  readonly " $fragmentType": "Bullet_item";
};
export type Bullet_item$key = {
  readonly " $data"?: Bullet_item$data;
  readonly " $fragmentSpreads": FragmentRefs<"Bullet_item">;
};

const node: ReaderFragment = (function(){
var v0 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v1 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "kind",
  "storageKey": null
},
v2 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v3 = [
  (v1/*:: as any*/),
  (v0/*:: as any*/),
  (v2/*:: as any*/)
],
v4 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "title",
  "storageKey": null
},
v5 = [
  (v2/*:: as any*/)
],
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "startTime",
  "storageKey": null
},
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "endTime",
  "storageKey": null
},
v8 = [
  (v0/*:: as any*/),
  (v4/*:: as any*/)
];
return {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "Bullet_item",
  "selections": [
    (v0/*:: as any*/),
    {
      "alias": null,
      "args": null,
      "kind": "ScalarField",
      "name": "version",
      "storageKey": null
    },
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
      "concreteType": "Party",
      "kind": "LinkedField",
      "name": "presenterParty",
      "plural": false,
      "selections": (v3/*:: as any*/),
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
        (v0/*:: as any*/),
        (v4/*:: as any*/),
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
        {
          "alias": null,
          "args": null,
          "concreteType": "Party",
          "kind": "LinkedField",
          "name": "assigneeParties",
          "plural": true,
          "selections": (v3/*:: as any*/),
          "storageKey": null
        },
        {
          "args": null,
          "kind": "FragmentSpread",
          "name": "TaskRow_task"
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
        (v0/*:: as any*/),
        (v2/*:: as any*/),
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "status",
          "storageKey": null
        },
        {
          "args": null,
          "kind": "FragmentSpread",
          "name": "EquipmentRow_equipment"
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
        (v0/*:: as any*/),
        (v2/*:: as any*/),
        {
          "alias": null,
          "args": null,
          "concreteType": "Party",
          "kind": "LinkedField",
          "name": "primaryParty",
          "plural": false,
          "selections": (v5/*:: as any*/),
          "storageKey": null
        },
        {
          "args": null,
          "kind": "FragmentSpread",
          "name": "RoleRow_role"
        }
      ],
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
        (v6/*:: as any*/),
        (v7/*:: as any*/),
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
          "concreteType": "CalendarEvent",
          "kind": "LinkedField",
          "name": "event",
          "plural": false,
          "selections": (v8/*:: as any*/),
          "storageKey": null
        },
        {
          "args": null,
          "kind": "FragmentSpread",
          "name": "EventRow_occurrence"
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
        (v0/*:: as any*/),
        (v6/*:: as any*/),
        (v7/*:: as any*/),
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
          "selections": (v5/*:: as any*/),
          "storageKey": null
        },
        {
          "args": null,
          "kind": "FragmentSpread",
          "name": "ReservationRow_reservation"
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
        (v0/*:: as any*/),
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
      "selections": (v8/*:: as any*/),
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
        (v0/*:: as any*/),
        (v4/*:: as any*/),
        (v1/*:: as any*/)
      ],
      "storageKey": null
    }
  ],
  "type": "AgendaItem",
  "abstractKey": null
};
})();

(node as any).hash = "2dd370067d6b68155344555bad51d15e";

export default node;
