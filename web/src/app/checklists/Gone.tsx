import { Link } from "react-router";

/** Instead of a checklist or run that isn't the unit's, or was deleted. */
export default function Gone({
  unitId,
  what,
}: {
  unitId: string;
  what: string;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="m-0 font-title text-3xl text-navy">
        This {what} isn't here
      </h1>
      <p className="mt-4">
        It may have been deleted. Go back to{" "}
        <Link
          to={`/app/u/${unitId}/checklists`}
          className="text-navy underline"
        >
          Checklists
        </Link>
        .
      </p>
    </div>
  );
}
