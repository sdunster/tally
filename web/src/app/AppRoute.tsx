import { Suspense } from "react";
import { Outlet, Route, Routes } from "react-router";

import AuthenticatedSession from "../auth/AuthenticatedSession";
import SignInCallback from "../auth/SignInCallback";
import LoadingIndicator from "../components/LoadingIndicator";
import RelayErrorBoundary from "../components/RelayErrorBoundary";
import AppShell from "./AppShell";
import AuditLogPage from "./audit/AuditLogPage";
import Home from "./Home";
import MeetingDoc from "./meetings/doc/MeetingDoc";
import MeetingScreen from "./meetings/MeetingScreen";
import MeetingsPage from "./meetings/MeetingsPage";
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
              <Outlet />
            </RequireUnit>
          </AuthenticatedSession>
        }
      >
        {/* Outside the shell: each is the whole screen, for a projector. */}
        <Route
          path="u/:unitId/meetings/:meetingId"
          element={
            <RelayErrorBoundary canRetry>
              <Suspense fallback={<LoadingIndicator />}>
                <MeetingDoc />
              </Suspense>
            </RelayErrorBoundary>
          }
        />
        <Route
          path="u/:unitId/meetings/:meetingId/agenda"
          element={
            <RelayErrorBoundary canRetry>
              <Suspense fallback={<LoadingIndicator />}>
                <MeetingScreen />
              </Suspense>
            </RelayErrorBoundary>
          }
        />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="u/:unitId/meetings" element={<MeetingsPage />} />
          <Route path="u/:unitId/audit" element={<AuditLogPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
