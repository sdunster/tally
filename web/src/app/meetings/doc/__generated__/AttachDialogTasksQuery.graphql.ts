/**
 * @generated SignedSource<<cf258c0955166bd11ebafcad5e2b976a>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type PartyKind = "CONTACT" | "MEMBER" | "TEXT" | "%future added value";
export type AttachDialogTasksQuery$variables = {
  unitId: string;
};
export type AttachDialogTasksQuery$data = {
  readonly tallyLocation: {
    readonly due: ReadonlyArray<{
      readonly assigneeParties: ReadonlyArray<{
        readonly kind: PartyKind;
        readonly name: string;
      }>;
      readonly dueDate: string | null | undefined;
      readonly id: string;
      readonly overdue: boolean;
      readonly title: string;
    }>;
    readonly scheduled: ReadonlyArray<{
      readonly assigneeParties: ReadonlyArray<{
        readonly kind: PartyKind;
        readonly name: string;
      }>;
      readonly dueDate: string | null | undefined;
      readonly id: string;
      readonly overdue: boolean;
      readonly title: string;
    }>;
  };
};
export type AttachDialogTasksQuery = {
  response: AttachDialogTasksQuery$data;
  variables: AttachDialogTasksQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "unitId"
  }
],
v1 = [
  {
    "kind": "Variable",
    "name": "id",
    "variableName": "unitId"
  }
],
v2 = [
  {
    "kind": "Literal",
    "name": "view",
    "value": "DUE"
  }
],
v3 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "id",
  "storageKey": null
},
v4 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "title",
  "storageKey": null
},
v5 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "dueDate",
  "storageKey": null
},
v6 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "overdue",
  "storageKey": null
},
v7 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "kind",
  "storageKey": null
},
v8 = {
  "alias": null,
  "args": null,
  "kind": "ScalarField",
  "name": "name",
  "storageKey": null
},
v9 = [
  (v3/*:: as any*/),
  (v4/*:: as any*/),
  (v5/*:: as any*/),
  (v6/*:: as any*/),
  {
    "alias": null,
    "args": null,
    "concreteType": "Party",
    "kind": "LinkedField",
    "name": "assigneeParties",
    "plural": true,
    "selections": [
      (v7/*:: as any*/),
      (v8/*:: as any*/)
    ],
    "storageKey": null
  }
],
v10 = [
  {
    "kind": "Literal",
    "name": "view",
    "value": "SCHEDULED"
  }
],
v11 = [
  (v3/*:: as any*/),
  (v4/*:: as any*/),
  (v5/*:: as any*/),
  (v6/*:: as any*/),
  {
    "alias": null,
    "args": null,
    "concreteType": "Party",
    "kind": "LinkedField",
    "name": "assigneeParties",
    "plural": true,
    "selections": [
      (v7/*:: as any*/),
      (v8/*:: as any*/),
      (v3/*:: as any*/)
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": null,
    "name": "AttachDialogTasksQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": "due",
            "args": (v2/*:: as any*/),
            "concreteType": "Task",
            "kind": "LinkedField",
            "name": "tasks",
            "plural": true,
            "selections": (v9/*:: as any*/),
            "storageKey": "tasks(view:\"DUE\")"
          },
          {
            "alias": "scheduled",
            "args": (v10/*:: as any*/),
            "concreteType": "Task",
            "kind": "LinkedField",
            "name": "tasks",
            "plural": true,
            "selections": (v9/*:: as any*/),
            "storageKey": "tasks(view:\"SCHEDULED\")"
          }
        ],
        "storageKey": null
      }
    ],
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "AttachDialogTasksQuery",
    "selections": [
      {
        "alias": null,
        "args": (v1/*:: as any*/),
        "concreteType": "TallyLocation",
        "kind": "LinkedField",
        "name": "tallyLocation",
        "plural": false,
        "selections": [
          {
            "alias": "due",
            "args": (v2/*:: as any*/),
            "concreteType": "Task",
            "kind": "LinkedField",
            "name": "tasks",
            "plural": true,
            "selections": (v11/*:: as any*/),
            "storageKey": "tasks(view:\"DUE\")"
          },
          {
            "alias": "scheduled",
            "args": (v10/*:: as any*/),
            "concreteType": "Task",
            "kind": "LinkedField",
            "name": "tasks",
            "plural": true,
            "selections": (v11/*:: as any*/),
            "storageKey": "tasks(view:\"SCHEDULED\")"
          },
          (v3/*:: as any*/)
        ],
        "storageKey": null
      }
    ]
  },
  "params": {
    "cacheID": "ca60d2d696080cec6f2e9e0575fd6471",
    "id": null,
    "metadata": {},
    "name": "AttachDialogTasksQuery",
    "operationKind": "query",
    "text": "query AttachDialogTasksQuery(\n  $unitId: ID!\n) {\n  tallyLocation(id: $unitId) {\n    due: tasks(view: DUE) {\n      id\n      title\n      dueDate\n      overdue\n      assigneeParties {\n        kind\n        name\n        id\n      }\n    }\n    scheduled: tasks(view: SCHEDULED) {\n      id\n      title\n      dueDate\n      overdue\n      assigneeParties {\n        kind\n        name\n        id\n      }\n    }\n    id\n  }\n}\n"
  }
};
})();

(node as any).hash = "645823f27089913310c431978e9ab1c2";

export default node;
