import { useContext } from "react";
import { ViewerContext } from "./ViewerContext";

/** The signed-in member and their units. Must be called within `ViewerProvider`. */
export function useViewer() {
  const viewer = useContext(ViewerContext);
  if (viewer === undefined) {
    throw new Error("useViewer must be used within a ViewerProvider");
  }
  return viewer;
}
