# Tally

Tally is an app for NSW SES volunteers to run their unit. It runs on its own backend (`api/`, at `tally.sdunster.com`), independent of NSW SES: it receives no member, unit or attendance data from NSW SES or SESLogin. People, units and memberships are all created in Tally. For NSW SES, the app also signs members in and out of attendance at SESLogin directly, with a short-lived assertion Tally signs (the `sesLoginAssertion` mutation, [`api/src/seslogin_assertion.rs`](api/src/seslogin_assertion.rs)); no attendance data passes through Tally's API.

- [`app/`](app/) is the Expo mobile app. See its README.
- [`api/`](api/) is the Rust GraphQL backend. Its tables are in [`api/SCHEMA.md`](api/SCHEMA.md).
- [`web/`](web/) is the web app: the marketing site at `/` (its content plan is [`web/MARKETING.md`](web/MARKETING.md)), the pages the API links to (sign-in, adding a passkey, accepting an invitation and the landing page for a unit's join QR code), and the member area at `/app`. The member area is a few tools that suit a big screen, not the phone app on the web: tasks, checklists, equipment, reservations, the calendar, on-call roles, meetings, the map, photos, documents and the audit log. Members sign in to it through the same sign-in page as the app, as the `tally-web` OAuth client ([`api/src/oauth_clients.rs`](api/src/oauth_clients.rs)); see [`web/src/lib/session.ts`](web/src/lib/session.ts).
- [`core/`](core/) is `@tally/core`, the code the app and web app share.
- [`exporter/`](exporter/) is `tally-exporter`, which turns the API's logs and a few CloudWatch metrics into Prometheus metrics. It runs beside Prometheus on a private network, not in AWS.

To run the API and web app locally without AWS, against a database of their own, see [`local/`](local/) (`make dev-local`).

## License

[MIT](LICENSE)
