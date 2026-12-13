# Working on Tally

What isn't obvious from the code. Start with [`README.md`](README.md) for what each part is, and read [`app/AGENTS.md`](app/AGENTS.md) before changing the app.

## Checks and deploys

- `make check` runs the checks for every part, except the app's tests: run `npm test` in `app/` for those.
- **CI on `main` only checks `app/`** (`ci.yml`). The API's and web's checks run only as part of their deploys, so run theirs locally before pushing.
- Pushing to `preprod` or `prod` deploys there. A deploy runs only when that part's files changed.
- **Preprod uses prod's data:** the same tables, files, secrets and passkeys. Anything stored must be readable by the version still on prod, and by the version you'd roll back to.
- The push Lambda (`tally-push`) deploys only from `prod`, so changes to push notifications can't be tried on preprod.

## Upgrading dependencies

- One commit per upgrade. Check the latest versions and release notes first, as what's below dates quickly.
- **App:** use `npx expo install --check` and stay on the versions it expects, including React Native, React, Reanimated and Screens. A change to native code needs new builds and a test on real devices, as CI only builds the JavaScript.
- **App, local iOS builds:** `ios/` and `android/` are generated. If `pod install` complains about changed versions, delete `ios/Pods` and `ios/Podfile.lock`, or do a clean `npx expo prebuild`.
- **Web:** update packages by name. A bare `npm update` moves `zod-validation-error` to 3.x, which crashes ESLint.
- **Node:** `app/.nvmrc` and `web/.nvmrc` set the version CI uses.
- **Crypto or stored formats (API):** compare the old and new versions' output side by side, not only new against new. Token hashes, signed media links, OAuth client IDs and passkeys all have to keep matching.
- **Infra:** run `terraform plan` on the old and new provider and compare them.

## Passkeys

Every passkey sign-in saves the passkey again, so preprod and prod must be able to read each other's. `api/src/passkey.rs` has tests with a passkey made by webauthn-rs 0.5.5; keep them passing.

New passkeys are limited to ES256 and RS256 (`KEY_TYPES`). webauthn-rs 0.6 prefers ES384, but 0.5 can't verify it. [#66](https://github.com/sdunster/tally/issues/66) covers when that can change.

## State of things (14 December 2026)

Dependencies were brought up to date on 12 and 14 December 2026, apart from what's listed below.

### To check with the next release

These were on `main` but not yet on prod. Remove each one once it's been checked.

- **SESLogin sign-in** from the app, on preprod: hmac 0.13, sha2 0.11 and p256 0.14 handle the signature AWS KMS makes.
- **Passkeys** on preprod, on iPhone and Android: sign in with an existing one, and add a new one (webauthn-rs 0.6).
- **The app on real devices** (Expo 58.1, React Native 0.88.2): sign-in, push notifications, scanning a QR code, location, the map, and joining a WiFi network (react-native-wifi-reborn 4.14.1). The Android build hadn't been run at all.
- **A push notification**, after the prod deploy: its signing uses the new p256.

### Worth doing

- [#66](https://github.com/sdunster/tally/issues/66): allow ES384 passkeys, once prod is on webauthn-rs 0.6 and won't go back to 0.5.
- [#67](https://github.com/sdunster/tally/issues/67): use route names for `redirectTo` in the app's root layout.
- [#68](https://github.com/sdunster/tally/issues/68): remove the expo-sqlite closing workaround.
- [#69](https://github.com/sdunster/tally/issues/69): drop the vendored OpenSSL from the API.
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
