import { Suspense } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router";

import AuthenticatedSession from "../auth/AuthenticatedSession";
import SignInCallback from "../auth/SignInCallback";
import LoadingIndicator from "../components/LoadingIndicator";
import RelayErrorBoundary from "../components/RelayErrorBoundary";
import { lazyWithReload } from "../lib/lazyWithReload";
import AppShell from "./AppShell";
import AuditLogPage from "./audit/AuditLogPage";
import CalendarPage from "./calendar/CalendarPage";
import ChecklistPage from "./checklists/ChecklistPage";
import ChecklistsPage from "./checklists/ChecklistsPage";
import { EditChecklistPage, NewChecklistPage } from "./checklists/EditorPages";
import RunPage from "./checklists/RunPage";
import DeletedDocumentsPage from "./documents/DeletedDocumentsPage";
import DocumentPage from "./documents/DocumentPage";
import DocumentsPage from "./documents/DocumentsPage";
import { EditDocumentPage, NewNotePage } from "./documents/EditorPages";
import {
  EditEquipmentPage,
  NewEquipmentPage,
} from "./equipment/EquipmentFormPages";
import EquipmentListPage from "./equipment/EquipmentListPage";
import EquipmentPage from "./equipment/EquipmentPage";
import StowagePage from "./equipment/StowagePage";
import Home from "./Home";
import MeetingDoc from "./meetings/doc/MeetingDoc";
import MeetingsPage from "./meetings/MeetingsPage";
import NotFound from "./NotFound";
import OnCallPage from "./oncall/OnCallPage";
import PhotosPage from "./photos/PhotosPage";
import PhotoUploadsProvider from "./photos/PhotoUploadsProvider";
import CheckPage from "./readiness/CheckPage";
import LibraryPage from "./readiness/LibraryPage";
import MediaPage from "./readiness/MediaPage";
import QrCodesPage from "./readiness/QrCodesPage";
import RequireSuper from "./readiness/RequireSuper";
import SubmissionPage from "./readiness/SubmissionPage";
import SubmissionsPage from "./readiness/SubmissionsPage";
import RequireUnit from "./RequireUnit";
import ReservationsPage from "./reservations/ReservationsPage";
import TasksPage from "./tasks/TasksPage";

// Its own chunk, as only the map needs Leaflet.
const MapPage = lazyWithReload("map", () => import("./map/MapPage"));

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
              <PhotoUploadsProvider>
                <Outlet />
              </PhotoUploadsProvider>
            </RequireUnit>
          </AuthenticatedSession>
        }
      >
        {/* Outside the shell: it takes up the whole window. */}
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
        {/* Where a meeting's other view was, for links to it. */}
        <Route
          path="u/:unitId/meetings/:meetingId/agenda"
          element={<Navigate to=".." relative="path" replace />}
        />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route path="u/:unitId/meetings" element={<MeetingsPage />} />
          <Route path="u/:unitId/calendar" element={<CalendarPage />} />
          <Route path="u/:unitId/photos" element={<PhotosPage />} />
          <Route path="u/:unitId/tasks" element={<TasksPage />} />
          <Route path="u/:unitId/map" element={<MapPage />} />
          <Route path="u/:unitId/reservations" element={<ReservationsPage />} />
          <Route path="u/:unitId/oncall" element={<OnCallPage />} />
          <Route path="u/:unitId/documents" element={<DocumentsPage />} />
          <Route path="u/:unitId/documents/new" element={<NewNotePage />} />
          <Route
            path="u/:unitId/documents/deleted"
            element={<DeletedDocumentsPage />}
          />
          <Route
            path="u/:unitId/documents/:documentId"
            element={<DocumentPage />}
          />
          <Route
            path="u/:unitId/documents/:documentId/edit"
            element={<EditDocumentPage />}
          />
          <Route path="u/:unitId/equipment" element={<EquipmentListPage />} />
          <Route
            path="u/:unitId/equipment/new"
            element={<NewEquipmentPage />}
          />
          <Route
            path="u/:unitId/equipment/:equipmentId"
            element={<EquipmentPage />}
          />
          <Route
            path="u/:unitId/equipment/:equipmentId/edit"
            element={<EditEquipmentPage />}
          />
          <Route
            path="u/:unitId/equipment/:equipmentId/stowage"
            element={<StowagePage />}
          />
          <Route path="u/:unitId/checklists" element={<ChecklistsPage />} />
          <Route
            path="u/:unitId/checklists/new"
            element={<NewChecklistPage />}
          />
          <Route
            path="u/:unitId/checklists/runs/:runId"
            element={<RunPage />}
          />
          <Route
            path="u/:unitId/checklists/:checklistId"
            element={<ChecklistPage />}
          />
          <Route
            path="u/:unitId/checklists/:checklistId/edit"
            element={<EditChecklistPage />}
          />
          <Route path="u/:unitId/audit" element={<AuditLogPage />} />
          {/* Readiness belongs to an instance, not a unit. Emails and printed links
              lead here, so keep these paths. */}
          <Route path="readiness" element={<RequireSuper />}>
            <Route index element={<LibraryPage />} />
            <Route path="checks/:checkId" element={<CheckPage />} />
            <Route path="qr" element={<QrCodesPage />} />
            <Route path="media" element={<MediaPage />} />
            <Route path="submissions" element={<SubmissionsPage />} />
            <Route
              path="submissions/:submissionId"
              element={<SubmissionPage />}
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
