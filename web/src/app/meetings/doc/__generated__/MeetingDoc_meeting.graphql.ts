/**
 * @generated SignedSource<<af6804eae0933e9f1adc870a612ecbf4>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type MeetingStatus = "FINISHED" | "IN_PROGRESS" | "PLANNED" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type MeetingDoc_meeting$data = {
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly " $fragmentSpreads": FragmentRefs<"Bullet_item">;
  }>;
  readonly startsAt: number;
  readonly status: MeetingStatus;
  readonly title: string;
  readonly " $fragmentSpreads": FragmentRefs<"MeetingHeader_meeting">;
  readonly " $fragmentType": "MeetingDoc_meeting";
};
export type MeetingDoc_meeting$key = {
  readonly " $data"?: MeetingDoc_meeting$data;
  readonly " $fragmentSpreads": FragmentRefs<"MeetingDoc_meeting">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "MeetingDoc_meeting",
  "selections": [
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
      "args": null,
      "kind": "FragmentSpread",
      "name": "MeetingHeader_meeting"
    },
    {
      "alias": null,
      "args": null,
      "concreteType": "AgendaItem",
      "kind": "LinkedField",
      "name": "items",
      "plural": true,
      "selections": [
        {
          "alias": null,
          "args": null,
          "kind": "ScalarField",
          "name": "id",
          "storageKey": null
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
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "c7fe4fccb2477a8e6aa515836a08a156";

export default node;
