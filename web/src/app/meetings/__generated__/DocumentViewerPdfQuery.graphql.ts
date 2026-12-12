/**
 * @generated SignedSource<<7af6e0c06613c0f306dd4ac7b613f3e8>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type DocumentViewerPdfQuery$variables = {
  id: string;
};
export type DocumentViewerPdfQuery$data = {
  readonly documentDownload: {
    readonly url: string;
  };
};
export type DocumentViewerPdfQuery = {
  response: DocumentViewerPdfQuery$data;
  variables: DocumentViewerPdfQuery$variables;
};

const node: ConcreteRequest = (function(){
var v0 = [
  {
    "defaultValue": null,
    "kind": "LocalArgument",
    "name": "id"
  }
],
v1 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "id",
        "variableName": "id"
      }
    ],
    "concreteType": "DocumentDownload",
    "kind": "LinkedField",
    "name": "documentDownload",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "url",
        "storageKey": null
      }
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Fragment",
    "metadata": {
      "throwOnFieldError": true
    },
    "name": "DocumentViewerPdfQuery",
    "selections": (v1/*:: as any*/),
    "type": "QueryRoot",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": (v0/*:: as any*/),
    "kind": "Operation",
    "name": "DocumentViewerPdfQuery",
    "selections": (v1/*:: as any*/)
  },
  "params": {
    "cacheID": "2ea9d4b94a2a8efbfbce34922751ec94",
    "id": null,
    "metadata": {},
    "name": "DocumentViewerPdfQuery",
    "operationKind": "query",
    "text": "query DocumentViewerPdfQuery(\n  $id: ID!\n) {\n  documentDownload(id: $id) {\n    url\n  }\n}\n"
  }
};
})();

(node as any).hash = "3cec3a8382f84d073cc7c64abf4e2088";

export default node;
