import { Route, Routes } from "react-router";

import AuthenticatedSession from "../auth/AuthenticatedSession";
import SignInCallback from "../auth/SignInCallback";
import AppShell from "./AppShell";
import AuditLogPage from "./audit/AuditLogPage";
import Home from "./Home";
import NotFound from "./NotFound";
import RequireUnit from "./RequireUnit";

/**
 * The member area, mounted at `/app/*` (paths here are relative to it). Not the
 * phone app on the web: a few tools that suit a big screen, each its own route
 * under the shell.
 */
export default function AppRoute() {
  return (
    <Routes>
      {/* Outside the session gate: it is how a session starts. */}
      <Route path="callback" element={<SignInCallback />} />
      <Route
        element={
          <AuthenticatedSession>
            <RequireUnit>
              <AppShell />
            </RequireUnit>
          </AuthenticatedSession>
        }
      >
        <Route index element={<Home />} />
        <Route path="u/:unitId/audit" element={<AuditLogPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
