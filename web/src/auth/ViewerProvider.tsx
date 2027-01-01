import type { ReactNode } from "react";
import { graphql } from "react-relay";

import { useRetryableLazyLoadQuery } from "../components/useRetryableLazyLoadQuery";
import type { ViewerProviderQuery } from "./__generated__/ViewerProviderQuery.graphql";
import { ViewerContext } from "./ViewerContext";

// Read app-wide through `useViewer()` rather than here, which the relay/unused-fields
// rule can't see. This is the one query every `/app` page shares; anything a page
// needs beyond it is that page's own query.
/* eslint-disable relay/unused-fields */
const viewerProviderQuery = graphql`
  query ViewerProviderQuery @throwOnFieldError {
    tallyViewer {
      name
      userEmail
      isSuper
      isDev
      instances {
        id
        name
        features
      }
      locations {
        id
        name
        instanceId
        viewerIsAdmin
      }
    }
  }
`;
/* eslint-enable relay/unused-fields */

/**
 * Loads the signed-in member for `useViewer()`. Must be inside a
 * `RelayEnvironmentProvider` and a Suspense boundary (see `AuthenticatedSession`).
 */
export default function ViewerProvider({ children }: { children: ReactNode }) {
  const data = useRetryableLazyLoadQuery<ViewerProviderQuery>(
    viewerProviderQuery,
    {},
  );
  return (
    <ViewerContext.Provider value={data.tallyViewer}>
      {children}
    </ViewerContext.Provider>
  );
}
