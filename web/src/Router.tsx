import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { BrowserRouter, Route, Routes } from "react-router";

import LoadingIndicator from "./components/LoadingIndicator";
import PageErrorFallback from "./components/PageErrorFallback";
import { lazyWithReload } from "./lib/lazyWithReload";

import TallyAddPasskey from "./tally/TallyAddPasskey";
import TallySignIn from "./tally/TallySignIn";
import TallyInvite from "./tally/TallyInvite";
import TallyJoin from "./tally/TallyJoin";
import TallyPrivacy from "./tally/TallyPrivacy";
import TallyReadiness from "./tally/TallyReadiness";
import TallySupport from "./tally/TallySupport";
import Landing from "./landing/Landing";

// The member area is its own chunk, so Relay never loads for the public pages.
const AppRoute = lazyWithReload("app", () => import("./app/AppRoute"));

export default function Router() {
  return (
    <BrowserRouter>
      {/* Backstop for anything that escapes a more specific boundary below. */}
      <ErrorBoundary FallbackComponent={PageErrorFallback}>
        <Suspense fallback={<LoadingIndicator />}>
          <Routes>
            {/* The OAuth authorization page the app opens (see api/src/tally_sign_in.rs). */}
            <Route path="/tally/sign-in" element={<TallySignIn />} />
            {/* Adding a passkey from Tally's settings, authorised by the single-use
            ticket in the URL fragment (see api/src/graphql/tally_passkeys.rs). */}
            <Route path="/tally/passkey" element={<TallyAddPasskey />} />
            {/* Accepting an invitation to a location; the token is in the fragment
            (see api/src/invites.rs). */}
            <Route path="/invite" element={<TallyInvite />} />
            {/* What a unit's join QR code opens in a browser; the token is in the fragment
            (see api/src/join.rs). */}
            <Route path="/join" element={<TallyJoin />} />
            {/* What a QR code on a vehicle opens in a browser; with the app, it opens
            that vehicle's readiness checks there. */}
            <Route path="/readiness/:classId" element={<TallyReadiness />} />
            {/* The marketing site (see web/MARKETING.md). */}
            <Route path="/" element={<Landing />} />
            {/* Linked from the app and its store listings. */}
            <Route path="/privacy" element={<TallyPrivacy />} />
            <Route path="/support" element={<TallySupport />} />
            {/* The member area: signed-in tools for the web (see app/AppRoute.tsx). */}
            <Route path="/app/*" element={<AppRoute />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
