/**
 * @generated SignedSource<<414e4c286c47d4e469be80441cf072e9>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type MeetingStatus = "FINISHED" | "IN_PROGRESS" | "PLANNED" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type MeetingDoc_meeting$data = {
  readonly description: string;
  readonly finishedAt: number | null | undefined;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly " $fragmentSpreads": FragmentRefs<"Bullet_item">;
  }>;
  readonly startedAt: number | null | undefined;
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
      "name": "description",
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

(node as any).hash = "e3f261947873d1b88933ac614d3b776c";

export default node;
