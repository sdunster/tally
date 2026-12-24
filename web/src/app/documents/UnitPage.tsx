import type { ReactNode } from "react";
import { useParams } from "react-router";

import { useViewer } from "../../auth/useViewer";
import NotFound from "../NotFound";

/** The unit in the URL, for a page about it, or that there is no such page. */
export default function UnitPage({
  children,
}: {
  children: (unit: { id: string; name: string }) => ReactNode;
}) {
  const { unitId } = useParams();
  const { locations } = useViewer();
  const unit = locations.find((l) => l.id === unitId);
  return unit ? children(unit) : <NotFound />;
}
