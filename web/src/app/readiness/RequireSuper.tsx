import { NavLink, Outlet } from "react-router";

import { useViewer } from "../../auth/useViewer";
import { Muted } from "../../components/ui/Muted";
import { cn } from "../../lib/tw";
import { selectClass } from "./styles";
import { useInstance } from "./useInstance";

const TABS = [
  { path: "", name: "Library" },
  { path: "submissions", name: "Submissions" },
  { path: "qr", name: "QR codes" },
  { path: "media", name: "Photos and videos" },
];

/** What every Readiness page has above it. Only super users get further. */
export default function RequireSuper() {
  const { isSuper, instances } = useViewer();
  const { instance, search, choose } = useInstance();

  if (!isSuper || !instance) {
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="m-0 font-title text-3xl text-navy">Readiness</h1>
        <p className="mt-4">
          Only super users can see this page. To do a check, open Readiness in
          the Tally app.
        </p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 print:hidden">
        <div className="flex flex-wrap items-end gap-4">
          <h1 className="m-0 font-title text-3xl text-navy">Readiness</h1>
          {instances.length > 1 ? (
            <select
              className={selectClass}
              aria-label="Organisation"
              value={instance.id}
              onChange={(e) => choose(e.target.value)}
            >
              {instances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          ) : (
            <Muted className="m-0">{instance.name}</Muted>
          )}
        </div>
        {!instance.features.includes("READINESS") && (
          <Muted className="mt-2 mb-0">
            Readiness isn't turned on for {instance.name}, so the app doesn't
            offer it.
          </Muted>
        )}
        <nav className="mt-4 flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <NavLink
              key={tab.path}
              to={{ pathname: `/app/readiness/${tab.path}`, search }}
              end={tab.path === ""}
              className={({ isActive }) =>
                cn(
                  "rounded-full border border-navy/30 px-4 py-1.5 text-navy no-underline",
                  isActive && "border-navy bg-navy text-white dark:text-black",
                )
              }
            >
              {tab.name}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
