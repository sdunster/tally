import { useSearchParams } from "react-router";

import { useViewer } from "../../auth/useViewer";

/**
 * The instance a Readiness page is about: the one in the URL (`?instance=`), or the first
 * with Readiness on. `search` carries it to another page.
 */
export function useInstance() {
  const { instances } = useViewer();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("instance");
  const instance =
    instances.find((i) => i.id === wanted) ??
    instances.find((i) => i.features.includes("READINESS")) ??
    instances.at(0);
  return {
    instance,
    search: instance ? `?instance=${encodeURIComponent(instance.id)}` : "",
    // What else is in the URL (filters, a cursor) is about the one before.
    choose: (id: string) => setParams({ instance: id }),
  };
}

/** The same, on a page below `RequireSuper`, which has made sure of one. */
export function useInstanceId(): string {
  const { instance } = useInstance();
  if (!instance) throw new Error("No instance");
  return instance.id;
}
