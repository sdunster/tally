import { Link } from "react-router";

import { useViewer } from "../auth/useViewer";
import { Muted } from "../components/ui/Muted";

/** The tools Tally on the web has, per unit. */
const TOOLS = [
  {
    path: "tasks",
    name: "Tasks",
    description:
      "The unit's shared to-do list: add, assign and complete tasks.",
  },
  {
    path: "checklists",
    name: "Checklists",
    description:
      "Work through a checklist, such as a vehicle pre-start, and see past results.",
  },
  {
    path: "equipment",
    name: "Equipment",
    description:
      "The unit's vehicles and gear: status, checks and what's stowed where.",
  },
  {
    path: "calendar",
    name: "Calendar",
    description:
      "Training nights, meetings and open days, with equipment reservations.",
  },
  {
    path: "oncall",
    name: "On call",
    description:
      "Who holds each of the unit's on-call roles, and how to reach them.",
  },
  {
    path: "meetings",
    name: "Meetings",
    description:
      "Present the meeting agenda, take notes and make changes as you go.",
  },
  {
    path: "map",
    name: "Map",
    description:
      "The unit's shared pins: hazards, gates, staging areas and more.",
  },
  {
    path: "reservations",
    name: "Reservations",
    description: "Book vehicles and gear for a time, as a list or a timeline.",
  },
  {
    path: "photos",
    name: "Photos",
    description: "Look through the unit's photos, and add yours from here.",
  },
  {
    path: "documents",
    name: "Documents (beta)",
    description: "Read, write and file the unit's notes and PDFs.",
  },
  {
    path: "audit",
    name: "Audit log",
    description: "Every change to the unit's tasks, notes, equipment and more.",
  },
];

function ToolCard({
  to,
  name,
  description,
}: {
  to: string;
  name: string;
  description: string;
}) {
  return (
    <li>
      <Link
        to={to}
        className="block h-full rounded-2xl border border-black/10 bg-surface-panel p-5 text-ink no-underline shadow-sm hover:border-navy/40 dark:border-white/10"
      >
        <span className="block text-lg font-semibold text-navy">{name}</span>
        <Muted className="mt-1 mb-0 text-sm">{description}</Muted>
      </Link>
    </li>
  );
}

/** The member area's home page: each of the member's units and its tools. */
export default function Home() {
  const { name, locations, instances, isSuper } = useViewer();
  const units = [...locations].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="m-0 font-title text-3xl text-navy">Welcome, {name}</h1>
      <div className="mt-8 flex flex-col gap-8">
        {isSuper &&
          instances
            .filter((i) => i.features.includes("READINESS"))
            .map((instance) => (
              <section key={instance.id}>
                <h2 className="m-0 mb-3 text-xl font-semibold">
                  All of {instance.name}
                </h2>
                <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
                  <ToolCard
                    to={`/app/readiness?instance=${encodeURIComponent(instance.id)}`}
                    name="Readiness"
                    description="Equipment checks: the library, QR codes and what people have submitted. For super users."
                  />
                </ul>
              </section>
            ))}
        {units.map((unit) => (
          <section key={unit.id}>
            <h2 className="m-0 mb-3 text-xl font-semibold">{unit.name}</h2>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {TOOLS.map((tool) => (
                <ToolCard
                  key={tool.path}
                  to={`/app/u/${unit.id}/${tool.path}`}
                  name={tool.name}
                  description={tool.description}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
