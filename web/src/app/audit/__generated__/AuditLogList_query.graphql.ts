/**
 * @generated SignedSource<<acfa962f1db5f884e12e7461ed896f15>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ReaderFragment } from 'relay-runtime';
import { FragmentRefs } from "relay-runtime";
export type AuditLogList_query$data = {
  readonly tallyLocation: {
    readonly activity: {
      readonly edges: ReadonlyArray<{
        readonly node: {
          readonly at: number;
          readonly id: string;
          readonly " $fragmentSpreads": FragmentRefs<"AuditEventRow_event">;
        };
      }>;
    };
  };
  readonly " $fragmentType": "AuditLogList_query";
};
export type AuditLogList_query$key = {
  readonly " $data"?: AuditLogList_query$data;
  readonly " $fragmentSpreads": FragmentRefs<"AuditLogList_query">;
};

import AuditLogListPaginationQuery_graphql from './AuditLogListPaginationQuery.graphql';

const node: ReaderFragment = (function(){
var v0 = [
  "tallyLocation",
  "activity"
];
return {
  "argumentDefinitions": [
    {
      "defaultValue": 50,
      "kind": "LocalArgument",
      "name": "count"
    },
    {
      "defaultValue": null,
      "kind": "LocalArgument",
      "name": "cursor"
    },
    {
      "defaultValue": null,
      "kind": "LocalArgument",
      "name": "entityId"
    },
    {
      "defaultValue": null,
      "kind": "LocalArgument",
      "name": "entityTypes"
    },
    {
      "defaultValue": null,
      "kind": "LocalArgument",
      "name": "personId"
    },
    {
      "defaultValue": null,
      "kind": "LocalArgument",
      "name": "unitId"
    }
  ],
  "kind": "Fragment",
  "metadata": {
    "connection": [
      {
        "count": "count",
        "cursor": "cursor",
        "direction": "forward",
        "path": (v0/*:: as any*/)
      }
    ],
    "refetch": {
      "connection": {
        "forward": {
          "count": "count",
          "cursor": "cursor"
        },
        "backward": null,
        "path": (v0/*:: as any*/)
      },
      "fragmentPathInResult": [],
      "operation": AuditLogListPaginationQuery_graphql
    }
  },
  "name": "AuditLogList_query",
  "selections": [
    {
      "alias": null,
      "args": [
        {
          "kind": "Variable",
          "name": "id",
          "variableName": "unitId"
        }
      ],
      "concreteType": "TallyLocation",
      "kind": "LinkedField",
      "name": "tallyLocation",
      "plural": false,
      "selections": [
        {
          "alias": "activity",
          "args": [
            {
              "kind": "Variable",
              "name": "entityId",
              "variableName": "entityId"
            },
            {
              "kind": "Variable",
              "name": "entityTypes",
              "variableName": "entityTypes"
            },
            {
              "kind": "Variable",
              "name": "personId",
              "variableName": "personId"
            }
          ],
          "concreteType": "ChangeEventConnection",
          "kind": "LinkedField",
          "name": "__AuditLogList_activity_connection",
          "plural": false,
          "selections": [
            {
              "alias": null,
              "args": null,
              "concreteType": "ChangeEventEdge",
              "kind": "LinkedField",
              "name": "edges",
              "plural": true,
              "selections": [
                {
                  "alias": null,
                  "args": null,
                  "concreteType": "ChangeEvent",
                  "kind": "LinkedField",
                  "name": "node",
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
                      "name": "at",
                      "storageKey": null
                    },
                    {
                      "args": null,
                      "kind": "FragmentSpread",
                      "name": "AuditEventRow_event"
                    },
                    {
                      "alias": null,
                      "args": null,
                      "kind": "ScalarField",
                      "name": "__typename",
                      "storageKey": null
                    }
                  ],
                  "storageKey": null
                },
                {
                  "alias": null,
                  "args": null,
                  "kind": "ScalarField",
                  "name": "cursor",
                  "storageKey": null
                }
              ],
              "storageKey": null
            },
            {
              "alias": null,
              "args": null,
              "concreteType": "PageInfo",
              "kind": "LinkedField",
              "name": "pageInfo",
              "plural": false,
              "selections": [
                {
                  "alias": null,
                  "args": null,
                  "kind": "ScalarField",
                  "name": "endCursor",
                  "storageKey": null
                },
                {
                  "alias": null,
                  "args": null,
                  "kind": "ScalarField",
                  "name": "hasNextPage",
                  "storageKey": null
                }
              ],
              "storageKey": null
            }
          ],
          "storageKey": null
        }
      ],
      "storageKey": null
    }
  ],
  "type": "QueryRoot",
  "abstractKey": null
};
})();

(node as any).hash = "507cec3527608da2b974140684793115";

export default node;
