import { createContext } from "react";
import type { ViewerProviderQuery$data } from "./__generated__/ViewerProviderQuery.graphql";

export type Viewer = ViewerProviderQuery$data["tallyViewer"];

export const ViewerContext = createContext<Viewer | undefined>(undefined);
