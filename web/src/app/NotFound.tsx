import { Link } from "react-router";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="m-0 font-title text-3xl text-navy">Page not found</h1>
      <p className="mt-4">
        <Link to="/app" className="text-navy underline">
          Back to Tally
        </Link>
      </p>
    </div>
  );
}
