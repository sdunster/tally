# Tally

Tally is an app for NSW SES volunteers to run their unit. It runs on its own backend (`api/`, at `tally.sdunster.com`), independent of NSW SES: it receives no member, unit or attendance data from NSW SES or SESLogin. People, units and memberships are all created in Tally. The app can still sign in to SESLogin, NSW SES's attendance system and Tally's original backend, from a developer-only environment picker; see "Environments" in the app's README. For NSW SES, the app also signs members in and out of attendance at SESLogin directly, with a short-lived assertion Tally signs (the `sesLoginAssertion` mutation, [`api/src/seslogin_assertion.rs`](api/src/seslogin_assertion.rs)); no attendance data passes through Tally's API.

- [`app/`](app/) is the Expo mobile app. See its README.
- [`api/`](api/) is the Rust GraphQL backend. Its tables are in [`api/SCHEMA.md`](api/SCHEMA.md).
- [`web/`](web/) is the small web app the API links to: the marketing site at `/` (its content plan is [`web/MARKETING.md`](web/MARKETING.md)), sign-in, adding a passkey, accepting an invitation and the landing page for a unit's join QR code.
