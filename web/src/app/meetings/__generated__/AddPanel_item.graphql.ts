/**
 * @generated SignedSource<<420bf82dce2e94dc3986decb15cc4510>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type AddPanel_item$data = {
  readonly calendarEventIds: ReadonlyArray<string>;
  readonly documentIds: ReadonlyArray<string>;
  readonly equipmentIds: ReadonlyArray<string>;
  readonly noteIds: ReadonlyArray<string>;
  readonly onCallRoleIds: ReadonlyArray<string>;
  readonly photoAssetIds: ReadonlyArray<string>;
  readonly reservationIds: ReadonlyArray<string>;
  readonly taskIds: ReadonlyArray<string>;
  readonly " $fragmentType": "AddPanel_item";
};
export type AddPanel_item$key = {
  readonly " $data"?: AddPanel_item$data;
  readonly " $fragmentSpreads": FragmentRefs<"AddPanel_item">;
};

const node: ReaderFragment = {
  "argumentDefinitions": [],
  "kind": "Fragment",
  "metadata": null,
  "name": "AddPanel_item",
  "selections": [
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
    }
  ],
  "type": "AgendaItem",
  "abstractKey": null
};

(node as any).hash = "0b5219d74cd59df1230e0dc8c64a8e08";

export default node;
