import { useViewer } from "../auth/useViewer";

/** The member area's home page. Blank for now; its tools will be listed here. */
export default function Home() {
  const { name } = useViewer();
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="m-0 font-title text-3xl text-navy">Welcome, {name}</h1>
    </div>
  );
}
