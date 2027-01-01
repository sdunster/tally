# Working on Tally

What isn't obvious from the code. Start with [`README.md`](README.md) for what each part is, and read [`app/AGENTS.md`](app/AGENTS.md) before changing the app.

## Checks and deploys

- `make check` runs the checks for every part, except the app's tests: run `npm test` in `app/` for those.
- **CI (`ci.yml`) checks the app, API, exporter and web** on PRs and on `main`. It doesn't run `make test-local-db` or infra's format check, so run those locally. A push to `preprod` or `prod` runs only the deployed part's own checks.
- **A new, renamed or removed GraphQL operation in `app/` or `web/`** needs the same change in `exporter/src/operations.txt`, which says what feature it uses. The exporter's tests, part of `make check`, fail otherwise.
- `rust-advisories.yml` runs `cargo audit` on the API and exporter every Monday, and on PRs that change their crates. It fails on known vulnerabilities, not on crates that are only unmaintained or unsound.
- **`core/` is shared by the app and web,** so a change there needs both parts' checks. It also deploys web.
- Pushing to `preprod` or `prod` deploys there. A deploy runs only when that part's files changed.
- **Preprod uses prod's data:** the same tables, files, secrets and passkeys. Anything stored must be readable by the version still on prod, and by the version you'd roll back to.
- The push Lambda (`tally-push`) deploys only from `prod`, so changes to push notifications can't be tried on preprod.

## Upgrading dependencies

- **Dependabot** (`.github/dependabot.yml`) opens weekly PRs for the API, exporter, web and GitHub Actions, with minor and patch updates grouped. For the app it's set to security updates only. CI checks them, but still follow the advice below for crypto, stored formats and the app. When something under "Not yet" can move, remove its `ignore` too.
- One commit per upgrade when doing them by hand. Check the latest versions and release notes first, as what's below dates quickly.
- **App:** use `npx expo install --check` and stay on the versions it expects, including React Native, React, Reanimated and Screens. A change to native code needs new builds and a test on real devices, as CI only builds the JavaScript.
- **App, local iOS builds:** `ios/` and `android/` are generated. If `pod install` complains about changed versions, delete `ios/Pods` and `ios/Podfile.lock`, or do a clean `npx expo prebuild`.
- **Web:** update packages by name. A bare `npm update` moves `zod-validation-error` to 3.x, which crashes ESLint.
- **Node:** `app/.nvmrc` and `web/.nvmrc` set the version CI uses.
- **Crypto or stored formats (API):** compare the old and new versions' output side by side, not only new against new. Token hashes, signed media links, OAuth client IDs and passkeys all have to keep matching.
- **Infra:** run `terraform plan` on the old and new provider and compare them.

## Passkeys

Every passkey sign-in saves the passkey again, so preprod and prod must be able to read each other's. `api/src/passkey.rs` has tests with a passkey made by webauthn-rs 0.5.5; keep them passing.

New passkeys can be ES384, ES256 or RS256 (`KEY_TYPES`). webauthn-rs 0.5 can't verify ES384, so **don't roll the API back to a version from before 15 December 2026**, when prod moved to 0.6. Add another type only once every version you might roll back to can verify it.

## Stowed equipment

What's stowed on a vehicle (`stowed_item`) is only imported, with `import-stowage` in `api/src/bin/cli.rs`; nothing edits it yet. The app downloads it through `syncRecords`, and an API that doesn't know `STOWED_ITEM` refuses the app's whole sync. So the table and then the API have to be on prod before an app that asks for it is released, and after that **don't roll the API back to a version without it**.

## Readiness

Checks of vehicles and other equipment, for a whole instance (`READINESS` in its features). `api/SCHEMA.md` has the tables.

- **All editing is through MCP** (`/mcp`, `api/src/mcp/`), by super users; the website only shows checks, and takes uploads. Each tool runs a fixed GraphQL document as the signed-in user, so a new field needs adding there too. A test checks the documents against the schema.
- **MCP clients register themselves** (`/oauth/register`), and can name themselves anything. The sign-in page asks the person first, and the API refuses a sign-in that wasn't `approved`. Their tokens work on `/mcp` and nowhere else.
- **Printed QR codes** hold `https://tally.sdunster.com/readiness/<class id>?id=<call sign>`, and submissions are at `/app/readiness/submissions/<id>`. Neither path can change, and deleting a class breaks the codes already printed for it.
- **To start an instance:** `cli import-readiness <instance> readiness/hcv-gen-2.json`, then turn on `READINESS` with `cli set-instance-features`, which replaces the whole list. The import is refused once the instance has that class.
- The tables have to exist before the API that uses them, and that API has to be on prod before the app that asks for it is released.

## State of things (16 December 2026)

Dependencies were brought up to date on 12 and 14 December 2026, apart from what's listed below. Those upgrades are on prod, and were checked there and in the app.

### Worth doing

- **Terraform:** `terraform plan` always shows `max_delivery_seconds = 0 -> null` on `aws_sesv2_configuration_set.default`. It's a [bug in the AWS provider](https://github.com/hashicorp/terraform-provider-aws/issues/51115), still in 6.75. Nothing is wrong in AWS, and applying doesn't clear it. Check whether newer providers still show it.

### Not yet

| Upgrade | Why not |
|---|---|
| TypeScript 7 (app, web) | typescript-eslint doesn't support it, and web's lint crashes |
| ESLint 10 (app) | `eslint-plugin-react` and `eslint-plugin-import`, from `eslint-config-expo`, don't list support for it. Web is already on 10 |
| Expo 59, React Native 0.89, Reanimated 4.8, React 19.3.1 | Not what Expo 58 expects. Move to them with Expo 59 once it's released |
| Babel 8 with `@rolldown/plugin-babel` 0.3 (web) | Works, but gains little |
| `glob`, `minimatch` and `css-what` majors (app) | Dependabot flags them, but Expo and react-native-svg need the older majors. Don't override them |
| `chrono` and `chrono-tz` (API) | Marked unmaintained, with no fixed version to move to |
| `lru` 0.16 (API) | Flagged as unsound. It comes from async-graphql, which has to update it |
