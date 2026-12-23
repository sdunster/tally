import { Link } from "react-router";

/** Instead of a document that isn't on the unit's list. */
export default function Deleted({ unitId }: { unitId: string }) {
  const base = `/app/u/${unitId}/documents`;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="m-0 font-title text-3xl text-navy">
        This document isn't here
      </h1>
      <p className="mt-4">
        It may have been deleted. Look in{" "}
        <Link to={`${base}/deleted`} className="text-navy underline">
          Recently deleted
        </Link>
        , or go back to{" "}
        <Link to={base} className="text-navy underline">
          Documents
        </Link>
        .
      </p>
    </div>
  );
}
