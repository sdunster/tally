/**
 * @generated SignedSource<<ab608a205bd23d90356d5a31ea83e5c6>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type EventRepeat = "DAILY" | "WEEKLY" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type EventRow_occurrence$data = {
  readonly endDate: string | null | undefined;
  readonly endTime: number | null | undefined;
  readonly event: {
    readonly id: string;
    readonly repeat: EventRepeat | null | undefined;
    readonly title: string;
  };
  readonly startDate: string | null | undefined;
  readonly startTime: number | null | undefined;
  readonly " $fragmentType": "EventRow_occurrence";
};
export type EventRow_occurrence$key = {
  readonly " $data"?: EventRow_occurrence$data;
  readonly " $fragmentSpreads": FragmentRefs<"EventRow_occurrence">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "EventRow_occurrence",
  "selections": [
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
      "concreteType": "CalendarEvent",
      "kind": "LinkedField",
      "name": "event",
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
        },
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "repeat",
          "storageKey": null
        }
      ],
      "storageKey": null
    }
  ],
  "type": "CalendarEventOccurrence",
  "abstractKey": null
};

(node as any).hash = "0011eed4cbcec1334f7fd6390bbd50f3";

export default node;
