/**
 * @generated SignedSource<<0cca3e16510e2c7d18ae4050887b0066>>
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
  readonly title: string;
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
    }
  ],
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "56c031d45a968426e249e99facd83ecb";

export default node;
