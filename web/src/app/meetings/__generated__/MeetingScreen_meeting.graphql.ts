/**
 * @generated SignedSource<<491c1b67683173c085d25c9219aaa845>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type MeetingStatus = "FINISHED" | "IN_PROGRESS" | "PLANNED" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type MeetingScreen_meeting$data = {
  readonly finishedAt: number | null | undefined;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly text: string;
    readonly " $fragmentSpreads": FragmentRefs<"AddPanel_item" | "AgendaRail_item" | "TopicView_item">;
  }>;
  readonly startedAt: number | null | undefined;
  readonly startsAt: number;
  readonly status: MeetingStatus;
  readonly title: string;
  readonly version: number;
  readonly " $fragmentType": "MeetingScreen_meeting";
};
export type MeetingScreen_meeting$key = {
  readonly " $data"?: MeetingScreen_meeting$data;
  readonly " $fragmentSpreads": FragmentRefs<"MeetingScreen_meeting">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "MeetingScreen_meeting",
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
      "kind": "ScalarField",
      "name": "version",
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
          "name": "text",
          "storageKey": null
        },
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
          "name": "AddPanel_item"
        }
      ],
      "storageKey": null
    }
  ],
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "c73890effe7d60328eef4d3fde0526e6";

export default node;
