import { Link } from "react-router";

/** Instead of equipment that isn't on the unit's list. */
export default function NotHere({ unitId }: { unitId: string }) {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="m-0 font-title text-3xl text-navy">
        This equipment isn’t here
      </h1>
      <p className="mt-4">
        It may have been deleted. Go back to{" "}
        <Link to={`/app/u/${unitId}/equipment`} className="text-navy underline">
          Equipment
        </Link>
        .
      </p>
    </div>
  );
}
