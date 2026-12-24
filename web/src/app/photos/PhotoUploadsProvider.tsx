import { useEffect, useState, type ReactNode } from "react";
import { useRelayEnvironment } from "react-relay";

import { isBusy, PhotoUploads } from "./PhotoUploads";
import { PhotoUploadsContext } from "./usePhotoUploads";

/** Keeps photos being added while the member moves between pages. */
export default function PhotoUploadsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const environment = useRelayEnvironment();
  const [uploads] = useState(() => new PhotoUploads(environment));

  // Leaving Tally would stop them, so the browser asks first.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (uploads.current().some(isBusy)) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [uploads]);

  return <PhotoUploadsContext value={uploads}>{children}</PhotoUploadsContext>;
}
