# Tally

A mobile app for NSW SES volunteers. Tally will become a home for unit tools: qualifications, contacts, chat, events, notices, a shared unit map, equipment and vehicle management, todo lists and on-call rosters.

This first version sets up the base:

- **Sign in** with OAuth 2.0 + PKCE against [SESLogin](https://seslogin.com).
- **Feed**: a welcome card plus a mocked feed of unit and service activity.
- **Contacts**: mocked members you can search, then call, SMS or email.
- **More**: a 3-column grid of upcoming tools (placeholders for now).
- **Profile**: opened from the avatar in any header; shows your name and lets you log out.
- **Light and dark mode**: follows the system setting.

Built with [Expo](https://expo.dev) SDK 58, Expo Router (native tabs) and TypeScript. iOS is the primary target for now, but nothing is iOS-only.

## Getting started

```bash
npm install
npx expo run:ios      # build and run a development build in the iOS simulator (needs Xcode)
```

Tally uses native modules (secure storage, native tabs) and a custom `tally://` URL scheme for the OAuth redirect, so use a development build, not Expo Go. You can also build in the cloud with `npx eas-cli@latest build --profile development --platform ios`.

### Configuring SESLogin

OAuth settings live in `app.json` under `expo.extra.auth`:

```json
"auth": {
  "issuer": "https://test.seslogin.com",
  "clientId": "tally",
  "scopes": ["seslogin"]
}
```

1. Register a **public** client (no secret) for Tally on SESLogin with the redirect URI `tally://oauth/callback`.
2. The client ID is `tally`; change it here if SESLogin issues a different one.
3. Adjust `scopes` to match what SESLogin supports.

Endpoints come from the issuer's `/.well-known/oauth-authorization-server` metadata, falling back to `/.well-known/openid-configuration`. After sign-in, the member's name comes from the `userinfo` endpoint when there is one, otherwise from the `id_token` claims. Tokens are kept in the device keychain (`expo-secure-store`) and refreshed on launch when they have expired.

### Trying the UI without SESLogin

In development builds you can skip the real OAuth flow and sign in as a mock member:

```bash
EXPO_PUBLIC_MOCK_AUTH=1 npx expo start --web     # or with run:ios
```

The bypass only works when `__DEV__` is true, so it can never ship in a release build.

## Project layout

```
src/app/                 Expo Router routes
  _layout.tsx            Theme + auth providers; guards signed-in vs signed-out screens
  sign-in.tsx            Splash / "Login to get started"
  (tabs)/_layout.tsx     Native tab bar: Feed, Contacts, More
  (tabs)/(feed)/         Feed tab (own stack for its header)
  (tabs)/(contacts)/     Contacts tab
  (tabs)/(more)/         More tab
  profile.tsx            Profile modal with logout
  oauth/callback.tsx     Catches the OAuth redirect if it arrives as a deep link
src/auth/                OAuth flow, token storage, user claims
src/components/          Shared UI (Avatar, TallyLogo, ProfileButton)
src/mocks/               Mock feed, contacts and mini-app data
src/theme/               Light/dark palettes
```

## Checks

```bash
npm run typecheck
npm run lint
```
