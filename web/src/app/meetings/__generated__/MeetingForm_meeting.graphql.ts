/**
 * @generated SignedSource<<37cdf09bae20ac5f3ce686c02e7c799e>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type MeetingForm_meeting$data = {
  readonly description: string;
  readonly finishedAt: number | null | undefined;
  readonly id: string;
  readonly startedAt: number | null | undefined;
  readonly startsAt: number;
  readonly title: string;
  readonly version: number;
  readonly " $fragmentType": "MeetingForm_meeting";
};
export type MeetingForm_meeting$key = {
  readonly " $data"?: MeetingForm_meeting$data;
  readonly " $fragmentSpreads": FragmentRefs<"MeetingForm_meeting">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "MeetingForm_meeting",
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
      "name": "version",
      "storageKey": null
    }
  ],
  "type": "Meeting",
  "abstractKey": null
};

(node as any).hash = "cd054b92406831d14f85f0271f0f266f";

export default node;
