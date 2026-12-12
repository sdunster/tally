/**
 * @generated SignedSource<<abf8eb13fd6f8cedfb143ecfeb17f86c>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
export type MeetingStatus = "FINISHED" | "IN_PROGRESS" | "PLANNED" | "%future added value";
import { FragmentRefs } from "relay-runtime";
export type MeetingHeader_meeting$data = {
  readonly finishedAt: number | null | undefined;
  readonly startedAt: number | null | undefined;
  readonly startsAt: number;
  readonly status: MeetingStatus;
  readonly version: number;
  readonly " $fragmentType": "MeetingHeader_meeting";
};
export type MeetingHeader_meeting$key = {
  readonly " $data"?: MeetingHeader_meeting$data;
  readonly " $fragmentSpreads": FragmentRefs<"MeetingHeader_meeting">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "MeetingHeader_meeting",
  "selections": [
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
    }
  ],
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "4ef6204872e7bb64fd6a2a1f4e015875";

export default node;
