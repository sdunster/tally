import { BrowserRouter, Route, Routes } from "react-router";

import TallyAddPasskey from "./tally/TallyAddPasskey";
import TallySignIn from "./tally/TallySignIn";
import TallyInvite from "./tally/TallyInvite";
import TallyPrivacy from "./tally/TallyPrivacy";
import TallySupport from "./tally/TallySupport";

export default function Router() {
  return (
    <BrowserRouter>
      <Routes>
        {/* The OAuth authorization page the app opens (see api/src/tally_sign_in.rs). */}
        <Route path="/tally/sign-in" element={<TallySignIn />} />
        {/* Adding a passkey from Tally's settings, authorised by the single-use
            ticket in the URL fragment (see api/src/graphql/tally_passkeys.rs). */}
        <Route path="/tally/passkey" element={<TallyAddPasskey />} />
        {/* Accepting an invitation to a location; the token is in the fragment
            (see api/src/invites.rs). */}
        <Route path="/invite" element={<TallyInvite />} />
        {/* Linked from the app and its store listings. */}
        <Route path="/privacy" element={<TallyPrivacy />} />
        <Route path="/support" element={<TallySupport />} />
      </Routes>
    </BrowserRouter>
  );
}
