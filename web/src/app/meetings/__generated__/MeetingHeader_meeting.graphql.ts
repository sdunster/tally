/**
 * @generated SignedSource<<cc641c79b5344f1cba1a44ab984d0dce>>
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
  readonly " $fragmentSpreads": FragmentRefs<"MeetingForm_meeting">;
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
    },
    {
      "args": null,
      "kind": "FragmentSpread",
      "name": "MeetingForm_meeting"
    }
  ],
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "e190576c31ac16ced413827aae636f13";

export default node;
