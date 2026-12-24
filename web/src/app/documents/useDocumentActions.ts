import { useMemo } from "react";
import { useRelayEnvironment } from "react-relay";

import { DocumentActions } from "./actions";

export function useDocumentActions(unitId: string): DocumentActions {
  const environment = useRelayEnvironment();
  return useMemo(
    () => new DocumentActions(environment, unitId),
    [environment, unitId],
  );
}
